"""Check the TypeScript feature extractor against Python, stage by stage.

    uv run python -m training.scripts.feature_parity
    uv run python -m training.scripts.feature_parity --show 20

Runs every corpus row and every fixture in `shared/fixtures/parity.jsonl`
through both implementations. Python is the reference (D2): its normText,
tokens and structural values come from `training.src`, and its text block from
the fitted pipeline itself, so it is exactly what the model was trained on.
TypeScript runs under Node through `web/tools/features.mjs`, reading the
vocabulary, IDF and manifest that `export` wrote.

For each input the first stage that differs is reported, in pipeline order:
normText, tokens, structural, indices, values, length. A later stage is not
compared once an earlier one has failed, because it would differ for the same
reason.

Exits non-zero if any input differs.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

from training.src.dataset import DatasetError, read_jsonl, validate
from training.src.export import IDF_FILE, MANIFEST_FILE, VOCAB_FILE
from training.src.features import tokenize
from training.src.model import corpus_digest, feature_counts, load
from training.src.normalize import normalize
from training.src.structural import STRUCTURAL_NAMES, structural_features

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")
DEFAULT_MODEL = Path("training/artifacts/pruned")
DEFAULT_PACKAGE = Path("training/artifacts/onnx")
FIXTURES = Path("shared/fixtures/parity.jsonl")
NODE_TOOL = Path("web/tools/features.mjs")

# Both sides compute in float64. The text block differs only in summation
# order inside the L2 norm; structural values only in libm's last bit.
TEXT_TOLERANCE = 1e-9
STRUCTURAL_TOLERANCE = 1e-12

STAGES = ("normText", "tokens", "structural", "indices", "values", "length")


def _python_stages(texts: list[str], pipeline) -> list[dict[str, object]]:
    """Every stage, from the canonical implementation and the fitted pipeline."""
    text_count = feature_counts(pipeline)["text"]
    matrix = pipeline.named_steps["features"].transform(texts).tocsr()
    results = []
    for row, text in enumerate(texts):
        entries = sorted(
            (int(index), float(value))
            for index, value in zip(
                matrix.indices[matrix.indptr[row] : matrix.indptr[row + 1]],
                matrix.data[matrix.indptr[row] : matrix.indptr[row + 1]],
            )
            if index < text_count and value != 0.0
        )
        norm_text = normalize(text)
        results.append(
            {
                "normText": norm_text,
                "tokens": tokenize(norm_text),
                "structural": structural_features(text),
                "indices": [index for index, _ in entries],
                "values": [value for _, value in entries],
                "length": matrix.shape[1],
            }
        )
    return results


def _typescript_stages(inputs: list[tuple[str, str]], package: Path) -> list[dict[str, object]]:
    """Every stage, from the TypeScript modules under Node."""
    # ASCII-escaped JSON in, UTF-8 decoded out: no platform encoding in the path.
    payload = "".join(json.dumps({"id": key, "text": text}) + "\n" for key, text in inputs)
    completed = subprocess.run(
        ["node", str(NODE_TOOL), str(package)],
        input=payload.encode("ascii"),
        capture_output=True,
        check=False,
    )
    if completed.returncode != 0:
        raise RuntimeError(completed.stderr.decode("utf-8", errors="replace"))
    # split("\n"), not splitlines(): normText may legitimately contain U+2028,
    # U+0085 and other characters that splitlines() treats as line breaks.
    lines = completed.stdout.decode("utf-8").split("\n")
    return [json.loads(line) for line in lines if line]


def _first_difference(python: dict, typescript: dict) -> tuple[str, str] | None:
    """The first stage that differs and a one-line description, or None."""
    for stage in ("normText", "tokens"):
        if python[stage] != typescript[stage]:
            return stage, f"python {python[stage]!r}\n      typescript {typescript[stage]!r}"

    for offset, (left, right) in enumerate(zip(python["structural"], typescript["structural"])):
        if abs(left - right) > STRUCTURAL_TOLERANCE:
            name = STRUCTURAL_NAMES[offset]
            return "structural", f"{name}: python {left!r}, typescript {right!r}"

    if python["indices"] != typescript["indices"]:
        only_python = sorted(set(python["indices"]) - set(typescript["indices"]))
        only_typescript = sorted(set(typescript["indices"]) - set(python["indices"]))
        return "indices", f"python only {only_python[:10]}, typescript only {only_typescript[:10]}"

    for index, left, right in zip(python["indices"], python["values"], typescript["values"]):
        if abs(left - right) > TEXT_TOLERANCE:
            return "values", f"index {index}: python {left!r}, typescript {right!r}"

    if python["length"] != typescript["length"]:
        return "length", f"python {python['length']}, typescript {typescript['length']}"
    return None


def _largest_gaps(pairs: list[list[dict]]) -> tuple[float, float]:
    """Largest structural and text-value differences, Python against TypeScript."""
    structural = 0.0
    values = 0.0
    for python, typescript in pairs:
        for left, right in zip(python["structural"], typescript["structural"]):
            structural = max(structural, abs(left - right))
        for left, right in zip(python["values"], typescript["values"]):
            values = max(values, abs(left - right))
    return structural, values


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--package", type=Path, default=DEFAULT_PACKAGE)
    parser.add_argument("--show", type=int, default=10, help="mismatches to print in full")
    args = parser.parse_args(argv)

    for path, hint in (
        (args.corpus, "build_dataset"),
        (args.model, "train --vocabulary"),
        (args.package / VOCAB_FILE, "export"),
    ):
        if not path.exists():
            print(f"No {path}. Run {hint} first.", file=sys.stderr)
            return 2

    try:
        rows = read_jsonl(args.corpus)
        validate(rows)
    except DatasetError as error:
        print(f"Corpus is invalid:\n{error}", file=sys.stderr)
        return 1

    pipeline, metadata = load(args.model)
    if metadata.get("corpus_sha256") != corpus_digest(args.corpus):
        print("Model was fitted on a different corpus. Retrain it first.", file=sys.stderr)
        return 1
    manifest = json.loads((args.package / MANIFEST_FILE).read_text(encoding="utf-8"))
    if manifest["features"] != feature_counts(pipeline):
        print(f"{args.package} was exported from a different model. Re-export.", file=sys.stderr)
        return 1
    for name in (VOCAB_FILE, IDF_FILE):
        if not (args.package / name).exists():
            print(f"No {name} in {args.package}. Re-export.", file=sys.stderr)
            return 2

    fixtures = [
        json.loads(line)
        for line in FIXTURES.read_text(encoding="utf-8").split("\n")
        if line.strip()
    ]
    inputs = [(f"fixture:{item['id']}", item["text"]) for item in fixtures]
    inputs += [(row.id, row.text) for row in rows]
    texts = [text for _, text in inputs]

    python = _python_stages(texts, pipeline)
    typescript = _typescript_stages(inputs, args.package)
    if len(typescript) != len(inputs):
        print(f"TypeScript returned {len(typescript)} results for {len(inputs)} inputs.", file=sys.stderr)
        return 1

    failures: list[tuple[str, str, str]] = []
    for (key, _), left, right in zip(inputs, python, typescript):
        difference = _first_difference(left, right)
        if difference is not None:
            failures.append((key, *difference))

    # Measured over passing inputs only: a row that failed at an earlier stage
    # can share indices and still differ in value for that earlier reason.
    failed = {key for key, _, _ in failures}
    structural_gap, value_gap = _largest_gaps(
        [pair for (key, _), *pair in zip(inputs, python, typescript) if key not in failed]
    )
    by_stage = Counter(stage for _, stage, _ in failures)
    fixture_failures = sum(1 for key, _, _ in failures if key.startswith("fixture:"))

    print(f"Feature parity - Python against TypeScript ({args.package})")
    print(f"{len(fixtures)} fixtures + {len(rows)} corpus rows = {len(inputs)} inputs")
    print(f"tolerance: text {TEXT_TOLERANCE:g}, structural {STRUCTURAL_TOLERANCE:g}")
    print()
    print(f"{'first differing stage':<24}{'inputs':>8}")
    for stage in STAGES:
        print(f"  {stage:<22}{by_stage.get(stage, 0):>8}")
    print(f"  {'(none)':<22}{len(inputs) - len(failures):>8}")
    print()
    print(f"largest |d| structural {structural_gap:.3e}   text values {value_gap:.3e}")
    print(f"fixtures failing {fixture_failures} of {len(fixtures)}")

    for key, stage, detail in failures[: args.show]:
        print()
        print(f"  {key}  [{stage}]")
        print(f"      {detail}")

    print()
    if failures:
        print(f"FAIL - {len(failures)} of {len(inputs)} inputs differ")
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
