"""Compare the FP32 and INT8 graphs, and calibrate the one that ships.

    uv run python -m training.scripts.calibrate
    uv run python -m training.scripts.calibrate --package training/artifacts/onnx

Runs validation, test and hard negatives through both exported graphs in ONNX
Runtime, on the fitted pipeline's feature vectors, and reports for each:
PR-AUC, ROC-AUC, precision, recall and FPR at the manifest's threshold,
hard-negative FPR, and the file size.

Then calibration (docs/metrics.md section 4, 15 bins): fits the temperature on
validation logits of the deployed graph (D6) and reports FP32 ECE, deployed ECE
before and after, and the temperature, on validation and test. Mean probability
on the hard negatives is printed beside them, because ECE on an easy test split
says little about the messages users would actually see misjudged.

Writes the temperature into the package's `manifest.json` and a run record to
`calibration.json` beside it. The fit always starts from the graph's raw
logits, so running it again gives the same temperature.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort

from training.src.calibration import (
    ECE_BINS,
    expected_calibration_error,
    fit_temperature,
    probabilities,
)
from training.src.dataset import HARD_NEGATIVE, TEST, VALIDATION, DatasetError, read_jsonl, validate
from training.src.evaluate import (
    SplitMetrics,
    render_at_threshold,
    render_model_comparison,
    render_threshold_free,
    score,
)
from training.src.export import (
    DEPLOYED_PRECISION,
    MANIFEST_FILE,
    PRECISIONS,
    onnx_logits,
    update_manifest,
)
from training.src.model import corpus_digest, labels_to_targets, load
from training.src.report import render_table

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")
DEFAULT_MODEL = Path("training/artifacts/pruned")
DEFAULT_PACKAGE = Path("training/artifacts/onnx")
RECORD_FILE = "calibration.json"

SPLITS = (VALIDATION, TEST, HARD_NEGATIVE)
ECE_TARGET = 0.05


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
    missing = [name for name in (*PRECISIONS.values(), MANIFEST_FILE) if not (args.package / name).exists()]
    if missing:
        print(f"Missing from {args.package}: {', '.join(missing)}. Export with:", file=sys.stderr)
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
    threshold = manifest["threshold"]

    # Feature vectors once; every graph scores the same ones. TypeScript builds
    # identical vectors (feature_parity), so these are the browser's inputs.
    vectorize = pipeline.named_steps["features"]
    inputs = {}
    for split in SPLITS:
        split_rows = [row for row in rows if row.split == split]
        inputs[split] = (vectorize.transform([row.text for row in split_rows]), np.array(labels_to_targets(split_rows)))

    logits: dict[str, dict[str, np.ndarray]] = {}
    files: dict[str, dict[str, object]] = {}
    for precision, name in PRECISIONS.items():
        path = args.package / name
        data = path.read_bytes()
        files[precision] = {"file": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
        session = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
        logits[precision] = {split: onnx_logits(session, inputs[split][0]).astype(np.float64) for split in SPLITS}

    def metrics(precision: str, temperature: float = 1.0) -> list[SplitMetrics]:
        return [
            score(probabilities(logits[precision][split], temperature), inputs[split][1].tolist(), split=split, threshold=threshold)
            for split in SPLITS
        ]

    quality = {precision: metrics(precision) for precision in PRECISIONS}
    deployed = DEPLOYED_PRECISION
    temperature = fit_temperature(logits[deployed][VALIDATION], inputs[VALIDATION][1])

    def ece(precision: str, split: str, t: float) -> float:
        return expected_calibration_error(probabilities(logits[precision][split], t), inputs[split][1])

    def hard_mean(precision: str, t: float) -> float:
        return float(np.mean(probabilities(logits[precision][HARD_NEGATIVE], t)))

    calibration = {
        "fp32": {split: ece("fp32", split, 1.0) for split in (VALIDATION, TEST)},
        f"{deployed} before": {split: ece(deployed, split, 1.0) for split in (VALIDATION, TEST)},
        f"{deployed} after": {split: ece(deployed, split, temperature) for split in (VALIDATION, TEST)},
    }
    hard_means = {
        "fp32": hard_mean("fp32", 1.0),
        f"{deployed} before": hard_mean(deployed, 1.0),
        f"{deployed} after": hard_mean(deployed, temperature),
    }
    flips = {
        split: int(np.sum((logits["fp32"][split] >= 0) != (logits[deployed][split] >= 0))) for split in SPLITS
    }

    print(f"Calibration - {args.package}, deployed {deployed}")
    print(f"threshold {threshold} (manifest), {ECE_BINS} ECE bins")
    print()
    for precision in PRECISIONS:
        info = files[precision]
        print(f"{precision}: {info['file']}  {info['bytes']:,} bytes  {info['bytes'] / 1024:.1f} KiB")
        print(render_threshold_free(quality[precision]))
        print(render_at_threshold(quality[precision], threshold=threshold))
        print()
    print(f"fp32 against {deployed}")
    print(render_model_comparison(quality["fp32"], quality[deployed], reference_name="fp32", candidate_name=deployed))
    print(f"labels that differ between fp32 and {deployed} at logit 0: " + ", ".join(f"{s} {n}" for s, n in flips.items()))
    print()
    print(f"Temperature fitted on {VALIDATION}, {deployed} logits: {temperature:.4f}")
    print(
        render_table(
            ("model", f"{VALIDATION} ECE", f"{TEST} ECE", "hard-negative mean p"),
            [
                (name, f"{values[VALIDATION]:.4f}", f"{values[TEST]:.4f}", f"{hard_means[name]:.4f}")
                for name, values in calibration.items()
            ],
        )
    )
    after = calibration[f"{deployed} after"][TEST]
    print(f"  {TEST} ECE {after:.4f}   target < {ECE_TARGET} - {'meets' if after < ECE_TARGET else 'MISSES'}")
    print()

    record = {
        "modelVersion": manifest["modelVersion"],
        "package": str(args.package),
        "deployed": deployed,
        "threshold": threshold,
        "eceBins": ECE_BINS,
        "temperature": temperature,
        "ece": calibration,
        "hardNegativeMeanProbability": hard_means,
        "labelFlipsAtLogitZero": flips,
        "files": files,
        "metrics": {precision: {m.split: _metrics_dict(m) for m in quality[precision]} for precision in PRECISIONS},
        "environment": {
            "python": platform.python_version(),
            "onnxruntime": ort.__version__,
            "platform": platform.platform(),
        },
    }
    record_path = args.package / RECORD_FILE
    record_path.write_text(json.dumps(record, indent=2, allow_nan=False) + "\n", encoding="utf-8", newline="")
    update_manifest(args.package, temperature=round(temperature, 6))
    print(f"Wrote temperature {round(temperature, 6)} to {args.package / MANIFEST_FILE}")
    print(f"Wrote {record_path}")
    return 0


def _metrics_dict(m: SplitMetrics) -> dict[str, float]:
    """Every metric but the split name. NaN AUCs (single-class splits) are written as null."""
    values = {field: getattr(m, field) for field in SplitMetrics.__slots__ if field != "split"}
    return {key: None if isinstance(value, float) and np.isnan(value) else value for key, value in values.items()}


if __name__ == "__main__":
    raise SystemExit(main())
