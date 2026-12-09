"""Check the browser classifier end to end against the same graph in Python.

    uv run python -m training.scripts.browser_parity

Runs validation, test, hard negatives, the parity fixtures, and the probes and
edge cases from `parity` through two paths:

- Python: the fitted pipeline's feature vectors, scored by ONNX Runtime with
  the deployed `model.onnx`, then the manifest's temperature and threshold.
- browser: `web/tools/classify.mjs` under Node, which is the Worker's path —
  TypeScript features, onnxruntime-web on the same `model.onnx`, `probability`
  and `label` from `model.ts`, reading the exported package.

Both sides run the shipped graph, so INT8 quantization is on both and cancels:
what is left is TypeScript features, ORT Web against ORT, and the
logit-to-label step. `parity` checks each graph against its own arithmetic and
`calibrate` reports what quantization costs. Same gates as `parity`.

Exits non-zero if the largest probability difference exceeds the tolerance, if
any label flips, or if test PR-AUC differs at four decimal places.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort

from training.scripts.parity import EDGE_CASES, PROBES, PROBABILITY_TOLERANCE, PR_AUC_DECIMALS
from training.src.dataset import HARD_NEGATIVE, TEST, VALIDATION, DatasetError, read_jsonl, validate
from training.src.evaluate import score
from training.src.export import DEPLOYED_MODEL_FILE, MANIFEST_FILE, onnx_logits
from training.src.model import corpus_digest, labels_to_targets, load

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")
DEFAULT_MODEL = Path("training/artifacts/pruned")
DEFAULT_PACKAGE = Path("training/artifacts/onnx")
FIXTURES = Path("shared/fixtures/parity.jsonl")
NODE_TOOL = Path("web/tools/classify.mjs")


def _browser(texts: list[str], package: Path) -> list[dict]:
    """Logit, probability and label per text, from the Worker's path under Node."""
    # ASCII-escaped JSON both ways: no platform encoding in the path.
    payload = "".join(json.dumps({"id": i, "text": text}) + "\n" for i, text in enumerate(texts))
    completed = subprocess.run(
        ["node", str(NODE_TOOL), str(package)],
        input=payload.encode("ascii"),
        capture_output=True,
        check=False,
    )
    if completed.returncode != 0:
        raise RuntimeError(completed.stderr.decode("utf-8", errors="replace"))
    results = [json.loads(line) for line in completed.stdout.decode("ascii").split("\n") if line]
    if [r["id"] for r in results] != list(range(len(texts))):
        raise RuntimeError(f"{NODE_TOOL} returned {len(results)} results for {len(texts)} inputs")
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--package", type=Path, default=DEFAULT_PACKAGE)
    args = parser.parse_args(argv)

    if not args.corpus.exists():
        print(f"No corpus at {args.corpus}. Build it with build_dataset.", file=sys.stderr)
        return 2
    if not args.model.exists():
        print(f"No model at {args.model}. Fit it with train --vocabulary.", file=sys.stderr)
        return 2
    if not (args.package / DEPLOYED_MODEL_FILE).exists():
        print(f"No {DEPLOYED_MODEL_FILE} in {args.package}. Export it with:", file=sys.stderr)
        print("  uv run python -m training.scripts.export", file=sys.stderr)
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
    temperature = manifest["temperature"]
    threshold = manifest["threshold"]

    groups: list[tuple[str, list[str], list[int] | None]] = []
    for split in (VALIDATION, TEST, HARD_NEGATIVE):
        split_rows = [row for row in rows if row.split == split]
        groups.append((split, [row.text for row in split_rows], labels_to_targets(split_rows)))
    fixtures = [json.loads(line)["text"] for line in FIXTURES.read_text(encoding="utf-8").splitlines() if line]
    groups.append(("fixtures", fixtures, None))
    groups.append(("probes", list(PROBES), None))
    groups.append(("edge cases", list(EDGE_CASES), None))

    # One Node run for every input: startup is paid once.
    browser = _browser([text for _, texts, _ in groups for text in texts], args.package)

    session = ort.InferenceSession(str(args.package / DEPLOYED_MODEL_FILE), providers=["CPUExecutionProvider"])
    vectorize = pipeline.named_steps["features"]

    print(f"Browser parity - {args.package / DEPLOYED_MODEL_FILE}, Python ORT against {NODE_TOOL}")
    print(f"temperature {temperature}, threshold {threshold}, tolerance {PROBABILITY_TOLERANCE:g}")
    print()
    header = f"{'group':<14}{'rows':>6}{'max |dlogit|':>15}{'max |dp|':>12}{'flips':>7}"
    print(header)
    print("-" * len(header))

    worst_probability = 0.0
    total_flips = 0
    pr_auc_pair: tuple[float, float] | None = None
    offset = 0
    for name, texts, targets in groups:
        results = browser[offset : offset + len(texts)]
        offset += len(texts)

        reference_logit = onnx_logits(session, vectorize.transform(texts)).astype(np.float64)
        reference_p = 1.0 / (1.0 + np.exp(-reference_logit / temperature))
        browser_logit = np.array([r["logit"] for r in results], dtype=np.float64)
        browser_p = np.array([r["probability"] for r in results], dtype=np.float64)
        browser_scam = np.array([r["label"] == "scam" for r in results])

        probability_gap = float(np.max(np.abs(reference_p - browser_p)))
        flips = int(np.sum((reference_p >= threshold) != browser_scam))
        worst_probability = max(worst_probability, probability_gap)
        total_flips += flips
        print(
            f"{name:<14}{len(texts):>6}{np.max(np.abs(reference_logit - browser_logit)):>15.3e}"
            f"{probability_gap:>12.3e}{flips:>7}"
        )

        if name == TEST:
            pr_auc_pair = (
                score(reference_p, targets, split=name, threshold=threshold).pr_auc,
                score(browser_p, targets, split=name, threshold=threshold).pr_auc,
            )

    python_auc, browser_auc = pr_auc_pair
    auc_matches = round(python_auc, PR_AUC_DECIMALS) == round(browser_auc, PR_AUC_DECIMALS)
    print()
    print(f"Test PR-AUC   Python {python_auc:.6f}   browser {browser_auc:.6f}")
    print()

    failures = []
    if worst_probability > PROBABILITY_TOLERANCE:
        failures.append(f"max |dp| {worst_probability:.3e} exceeds {PROBABILITY_TOLERANCE:g}")
    if total_flips:
        failures.append(f"{total_flips} label(s) flipped at threshold {threshold}")
    if not auc_matches:
        failures.append(f"test PR-AUC differs at {PR_AUC_DECIMALS} decimals")

    if failures:
        print("FAIL")
        for failure in failures:
            print(f"  {failure}")
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
