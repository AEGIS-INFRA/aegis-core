"""Corpus and generator tests."""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from bs4 import BeautifulSoup

import generate as G
import validators as V
from categories import DENSITY_BUCKETS, PROMO_TAXONOMY, PROMO_TYPES, density_bucket_for_count

SEED = 20260720


def _annotations(root: Path) -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8"))
            for p in sorted((root / "annotations").glob("*.json"))]


# --------------------------------------------------------------------------- #
# The validator agrees with the generated corpus.
# --------------------------------------------------------------------------- #
def test_validator_passes(corpus):
    root, _ = corpus
    assert V.run(root, min_pages=220) == 0


# --------------------------------------------------------------------------- #
# Deterministic generation — same seed, byte-identical output.
# --------------------------------------------------------------------------- #
def test_deterministic(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    G.generate(30, SEED, a)
    G.generate(30, SEED, b)
    files = sorted((a / "pages").glob("*.html"))
    assert files, "no pages generated"
    for pa in files:
        assert pa.read_bytes() == (b / "pages" / pa.name).read_bytes()
        assert (a / "annotations" / f"{pa.stem}.json").read_bytes() == \
               (b / "annotations" / f"{pa.stem}.json").read_bytes()


def test_different_seed_differs(tmp_path):
    a, b = tmp_path / "a", tmp_path / "b"
    G.generate(20, SEED, a)
    G.generate(20, SEED + 1, b)
    same = sum((a / "pages" / p.name).read_bytes() == p.read_bytes()
               for p in (b / "pages").glob("*.html"))
    assert same < 20  # a different seed must change most pages


# --------------------------------------------------------------------------- #
# The count identity, on the parsed DOM.
# --------------------------------------------------------------------------- #
def test_count_identity(corpus):
    root, _ = corpus
    for ann in _annotations(root):
        html = (root / "pages" / f"{ann['page_id']}.html").read_text(encoding="utf-8")
        dom = len(re.findall(r"data-promo-type=", html))
        instances = ann["instances"]
        assert ann["total_promotional_instances"] == len(instances) == dom
        recomputed: dict[str, int] = {}
        for i in instances:
            recomputed[i["type"]] = recomputed.get(i["type"], 0) + 1
        assert ann["counts_by_type"] == recomputed


def test_selectors_resolve_uniquely(corpus):
    root, _ = corpus
    for ann in _annotations(root):
        soup = BeautifulSoup((root / "pages" / f"{ann['page_id']}.html").read_text(encoding="utf-8"), "lxml")
        for i in ann["instances"]:
            matched = soup.select(i["css_selector"])
            assert len(matched) == 1
            assert matched[0].get("data-promo-type") == i["type"]
            assert matched[0].name == i["tag_name"]


def test_taxonomy_values_only(corpus):
    root, _ = corpus
    for ann in _annotations(root):
        for i in ann["instances"]:
            assert i["type"] in PROMO_TYPES
        assert set(ann["counts_by_type"]) <= PROMO_TYPES


def test_min_taxonomy_coverage(corpus):
    root, _ = corpus
    agg = {t: 0 for t in PROMO_TAXONOMY}
    for ann in _annotations(root):
        for t, c in ann["counts_by_type"].items():
            agg[t] += c
    under = [t for t, c in agg.items() if c < 2]
    assert not under, f"types under-represented: {under}"


def test_density_bounds_and_distribution(corpus):
    root, _ = corpus
    buckets = {k: 0 for k in DENSITY_BUCKETS}
    anns = _annotations(root)
    for ann in anns:
        n = ann["total_promotional_instances"]
        assert 1 <= n <= 14
        buckets[density_bucket_for_count(n)] += 1
    total = len(anns)
    targets = {"low_1_to_2": 0.20, "medium_3_to_5": 0.35,
               "high_6_to_9": 0.30, "very_high_10_to_14": 0.15}
    for k, target in targets.items():
        assert abs(buckets[k] / total - target) < 0.08, (k, buckets[k] / total)


def test_manifest_agrees(corpus):
    root, _ = corpus
    man = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    anns = {a["page_id"]: a for a in _annotations(root)}
    assert man["page_count"] == len(anns)
    for e in man["pages"]:
        a = anns[e["page_id"]]
        assert e["total_promotional_instances"] == a["total_promotional_instances"]
        assert e["types"] == sorted(a["counts_by_type"])
    assert man["dataset_statistics"]["total_promotional_instances"] == \
        sum(a["total_promotional_instances"] for a in anns.values())


def test_no_external_resources(corpus):
    root, _ = corpus
    for p in (root / "pages").glob("*.html"):
        raw = p.read_text(encoding="utf-8")
        assert "http://" not in raw and "https://" not in raw


def test_no_duplicate_pages(corpus):
    root, _ = corpus
    seen: set[str] = set()
    for p in (root / "pages").glob("*.html"):
        h = hashlib.sha256(p.read_bytes()).hexdigest()
        assert h not in seen
        seen.add(h)


def test_pages_have_distractors(corpus):
    root, _ = corpus
    for ann in _annotations(root):
        assert len(ann["negative_distractors"]) >= 1


# --------------------------------------------------------------------------- #
# The validator detects deliberately-introduced defects.
# --------------------------------------------------------------------------- #
def _small(tmp_path: Path) -> Path:
    root = tmp_path / "c"
    G.generate(60, SEED, root)
    return root


def _first(root: Path, sub: str, pat: str) -> Path:
    return sorted((root / sub).glob(pat))[0]


def test_detect_external_resource(tmp_path):
    root = _small(tmp_path)
    p = _first(root, "pages", "*.html")
    p.write_text(p.read_text(encoding="utf-8").replace(
        "</body>", '<a href="http://tracker.example/x">x</a></body>'), encoding="utf-8")
    assert V.run(root, min_pages=50) != 0


def test_detect_missing_asset(tmp_path):
    root = _small(tmp_path)
    p = _first(root, "pages", "*.html")
    p.write_text(p.read_text(encoding="utf-8").replace(
        "</body>", '<img src="assets/images/does-not-exist.png"></body>'), encoding="utf-8")
    assert V.run(root, min_pages=50) != 0


def test_detect_duplicate_page(tmp_path):
    root = _small(tmp_path)
    pages = sorted((root / "pages").glob("*.html"))
    pages[1].write_bytes(pages[0].read_bytes())
    assert V.run(root, min_pages=50) != 0


def test_detect_count_mismatch(tmp_path):
    root = _small(tmp_path)
    a = _first(root, "annotations", "*.json")
    d = json.loads(a.read_text(encoding="utf-8"))
    d["total_promotional_instances"] += 1
    a.write_text(json.dumps(d), encoding="utf-8")
    assert V.run(root, min_pages=50) != 0


def test_detect_bad_taxonomy_value(tmp_path):
    root = _small(tmp_path)
    a = _first(root, "annotations", "*.json")
    d = json.loads(a.read_text(encoding="utf-8"))
    d["instances"][0]["type"] = "not_a_real_type"
    a.write_text(json.dumps(d), encoding="utf-8")
    assert V.run(root, min_pages=50) != 0
