"""Static validator for the promotion test corpus.

Re-parses every generated page with BeautifulSoup and checks it against its
annotation and the manifest. This is the independent proof that the corpus's
invariants hold — it does not trust the generator's in-memory bookkeeping.

    python generator/validators.py [--output DIR]

Exits non-zero if any check fails. Importable as ``validators.run(root)``.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup

from categories import LAYOUTS, PAGE_CATEGORIES, PROMO_TYPES, PROMO_TAXONOMY

# Substrings that would indicate a real tracking/analytics endpoint slipped in.
_TRACKER_MARKERS = (
    "google-analytics", "googletagmanager", "doubleclick", "googlesyndication",
    "facebook.net", "connect.facebook", "hotjar", "mixpanel", "segment.io",
    "gtag(", "ga(", "fbq(", "_gaq",
)
_HTTP_RE = re.compile(r"https?://", re.IGNORECASE)
_LOCAL_REF_ATTRS = ("src", "href", "poster")


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.checks = 0

    def check(self, ok: bool, msg: str) -> None:
        self.checks += 1
        if not ok:
            self.errors.append(msg)


def _load(path: Path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def _validate_page(html_path: Path, ann_path: Path, root: Path, rep: Report) -> dict | None:
    pid = html_path.stem
    if not ann_path.exists():
        rep.check(False, f"{pid}: missing annotation {ann_path.name}")
        return None
    try:
        ann = _load(ann_path)
    except json.JSONDecodeError as e:
        rep.check(False, f"{pid}: invalid JSON ({e})")
        return None

    raw = html_path.read_text(encoding="utf-8")
    soup = BeautifulSoup(raw, "lxml")

    # No external resources / trackers.
    rep.check(not _HTTP_RE.search(raw), f"{pid}: contains http(s):// resource reference")
    low = raw.lower()
    rep.check(not any(m in low for m in _TRACKER_MARKERS), f"{pid}: contains a tracker marker")

    # Local asset references must resolve on disk.
    for attr in _LOCAL_REF_ATTRS:
        for el in soup.find_all(attrs={attr: True}):
            val = el.get(attr)
            if not val or val.startswith(("#", "data:", "javascript:")):
                continue
            if _HTTP_RE.match(val):
                continue  # already flagged above
            target = (root / val.lstrip("/")) if val.startswith("/") else (root / "pages" / val)
            rep.check(target.exists(), f"{pid}: unresolved local asset '{val}'")

    promo_els = soup.select("[data-promo-type]")
    instances = ann.get("instances", [])
    total = ann.get("total_promotional_instances")

    # The core count identity.
    rep.check(len(promo_els) == len(instances),
              f"{pid}: {len(promo_els)} [data-promo-type] elements vs {len(instances)} instances")
    rep.check(total == len(instances),
              f"{pid}: total_promotional_instances {total} != {len(instances)} instances")
    rep.check(1 <= len(instances) <= 14, f"{pid}: {len(instances)} instances outside 1..14")
    rep.check(ann.get("promotional_content_present") is (len(instances) > 0),
              f"{pid}: promotional_content_present inconsistent")

    # counts_by_type must match instances and contain only present types.
    recomputed: dict[str, int] = {}
    for inst in instances:
        recomputed[inst["type"]] = recomputed.get(inst["type"], 0) + 1
    rep.check(ann.get("counts_by_type") == recomputed, f"{pid}: counts_by_type mismatch")
    rep.check(sum(recomputed.values()) == len(instances), f"{pid}: counts_by_type sum mismatch")

    # Per-instance: unique id, taxonomy type, selector matches exactly one element
    # with the matching data-promo-type and tag.
    ids = [i["id"] for i in instances]
    rep.check(len(set(ids)) == len(ids), f"{pid}: duplicate promo ids")
    dom_ids = set()
    for inst in instances:
        rep.check(inst["type"] in PROMO_TYPES, f"{pid}: '{inst['type']}' not in taxonomy")
        sel = inst["css_selector"]
        matched = soup.select(sel)
        rep.check(len(matched) == 1, f"{pid}: selector '{sel}' matched {len(matched)} elements")
        if len(matched) == 1:
            el = matched[0]
            rep.check(el.get("data-promo-type") == inst["type"],
                      f"{pid}: {sel} data-promo-type != annotation type")
            rep.check(el.name == inst["tag_name"],
                      f"{pid}: {sel} tag <{el.name}> != annotation tag_name <{inst['tag_name']}>")
            dom_ids.add(el.get("id"))

    # Bijection: every [data-promo-type] element is annotated (by id + type).
    ann_by_id = {i["id"]: i["type"] for i in instances}
    for el in promo_els:
        eid = el.get("id")
        rep.check(eid in ann_by_id, f"{pid}: element #{eid} has data-promo-type but no annotation")
        if eid in ann_by_id:
            rep.check(ann_by_id[eid] == el.get("data-promo-type"),
                      f"{pid}: element #{eid} type disagrees with annotation")

    # Distractors: present, resolve to exactly one non-promotional element.
    distractors = ann.get("negative_distractors", [])
    rep.check(len(distractors) >= 1, f"{pid}: no non-promotional distractors annotated")
    for d in distractors:
        matched = soup.select(d["css_selector"])
        rep.check(len(matched) == 1, f"{pid}: distractor '{d['css_selector']}' matched {len(matched)}")
        if matched:
            rep.check(matched[0].get("data-promo-type") is None,
                      f"{pid}: distractor '{d['css_selector']}' is actually promotional")

    return ann


def run(root: Path, min_pages: int = 220, require_full_taxonomy: bool = True) -> int:
    root = Path(root).resolve()
    rep = Report()

    html_files = sorted((root / "pages").glob("*.html"))
    rep.check(len(html_files) >= min_pages,
              f"only {len(html_files)} pages, need >= {min_pages}")

    seen_page_ids: set[str] = set()
    seen_hashes: dict[str, str] = {}
    agg_types: dict[str, int] = {t: 0 for t in PROMO_TAXONOMY}
    categories: set[str] = set()
    layouts: set[str] = set()
    annotations: dict[str, dict] = {}

    for html_path in html_files:
        pid = html_path.stem
        rep.check(pid not in seen_page_ids, f"duplicate page id {pid}")
        seen_page_ids.add(pid)

        digest = hashlib.sha256(html_path.read_bytes()).hexdigest()
        rep.check(digest not in seen_hashes,
                  f"{pid}: byte-identical to {seen_hashes.get(digest)}")
        seen_hashes[digest] = pid

        ann = _validate_page(html_path, root / "annotations" / f"{pid}.json", root, rep)
        if ann is None:
            continue
        annotations[pid] = ann
        for t, c in ann.get("counts_by_type", {}).items():
            if t in agg_types:
                agg_types[t] += c
        categories.add(ann.get("page_category", ""))
        layouts.add(ann.get("layout", ""))

    # Taxonomy coverage: every type at least twice.
    if require_full_taxonomy:
        under = sorted(t for t, c in agg_types.items() if c < 2)
        rep.check(not under, f"taxonomy types appearing < 2 times: {under}")

    # Diversity.
    rep.check(len(categories & set(PAGE_CATEGORIES)) >= 10,
              f"only {len(categories)} distinct page categories")
    rep.check(len(layouts & set(LAYOUTS)) >= 4, f"only {len(layouts)} distinct layouts")

    # Manifest agreement.
    manifest_path = root / "manifest.json"
    if not manifest_path.exists():
        rep.check(False, "manifest.json missing")
    else:
        man = _load(manifest_path)
        rep.check(man.get("page_count") == len(html_files), "manifest page_count mismatch")
        man_ids = {e["page_id"]: e for e in man.get("pages", [])}
        rep.check(set(man_ids) == set(annotations), "manifest pages != annotation set")
        for pid, ann in annotations.items():
            e = man_ids.get(pid)
            if not e:
                continue
            rep.check(e["total_promotional_instances"] == ann["total_promotional_instances"],
                      f"manifest total mismatch for {pid}")
            rep.check(e["types"] == sorted(ann["counts_by_type"]),
                      f"manifest types mismatch for {pid}")
        stats = man.get("dataset_statistics", {})
        rep.check(stats.get("total_promotional_instances") ==
                  sum(a["total_promotional_instances"] for a in annotations.values()),
                  "manifest dataset total mismatch")
        rep.check(stats.get("counts_by_type") == {t: c for t, c in agg_types.items() if c},
                  "manifest counts_by_type mismatch")

    # Report.
    if rep.errors:
        print(f"VALIDATION FAILED — {len(rep.errors)} error(s) across {rep.checks} checks:")
        for e in rep.errors[:60]:
            print("  -", e)
        if len(rep.errors) > 60:
            print(f"  ... and {len(rep.errors) - 60} more")
        return 1
    print(f"VALIDATION PASSED — {rep.checks} checks across {len(html_files)} pages.")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Validate the promotion test corpus.")
    ap.add_argument("--output", type=Path, default=Path(__file__).resolve().parent.parent)
    ap.add_argument("--min-pages", type=int, default=220)
    args = ap.parse_args(argv)
    return run(args.output, min_pages=args.min_pages)


if __name__ == "__main__":
    sys.exit(main())
