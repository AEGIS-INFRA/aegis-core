"""The linear model as an ONNX graph, and the manifest that travels with it.

Contract section 9 fixes the graph: `features [1, N] -> MatMul -> Add -> logit
[1, 1]`. It is built here by hand from `coef_` and `intercept_` rather than
converted with skl2onnx, because a converter exports the whole pipeline --
vectorizer, probability output, ZipMap -- and D3 keeps everything before the
logit in TypeScript. Two nodes are easier to write than to strip.

Contract section 11 fixes the manifest. Every value in it is read from the
fitted model's metadata, except the two that no milestone has measured yet:
`temperature` and `threshold`, which Milestone 9 fits against the artifact that
ships (D6).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
from sklearn.pipeline import Pipeline

from training.src.dataset import NEGATIVE_LABEL, POSITIVE_LABEL
from training.src.evaluate import REPORTING_THRESHOLD
from training.src.model import text_vectorizer

MODEL_FILE = "model.fp32.onnx"
MANIFEST_FILE = "manifest.json"

# Contract section 5 allows a readable vocabulary until Milestone 11 serializes
# `vocab.bin` and `idf.f32`. Milestone 7's TypeScript extractor reads these.
VOCAB_FILE = "vocab.json"
IDF_FILE = "idf.json"

INPUT_NAME = "features"
OUTPUT_NAME = "logit"

# Opset 17 and IR 8 are old enough for any ONNX Runtime Web release worth
# targeting and new enough for everything two nodes need. The onnx package
# would otherwise stamp its own latest IR, which older runtimes refuse to load.
OPSET = 17
IR_VERSION = 8

# Contract section 11. `schemaVersion` versions the contract and stays at 1 until
# the contract changes. `modelVersion` versions the weights and is pre-release
# until Milestone 13 ships a production package.
SCHEMA_VERSION = 1
MODEL_VERSION = "0.6.0"

# Contract section 10: 1.0 reduces `sigmoid(logit / temperature)` to a plain
# sigmoid, which is correct for an uncalibrated model. The threshold is the
# reporting convention every milestone so far has used. Both are placeholders
# until Milestone 9 measures them.
UNCALIBRATED_TEMPERATURE = 1.0
PLACEHOLDER_THRESHOLD = REPORTING_THRESHOLD


def build_graph(pipeline: Pipeline) -> onnx.ModelProto:
    """`features -> MatMul(W) -> Add(b) -> logit`, from a fitted binary pipeline.

    scikit-learn's binary `coef_` is `(1, N)` and `intercept_` is `(1,)`, so `W`
    is the transposed coefficient row. Both are cast to float32 here, once: this
    cast is the only numerical difference between the exported graph and the
    pipeline it came from, and `training.scripts.parity` measures it.
    """
    classifier = pipeline.named_steps["clf"]
    weights = classifier.coef_.T.astype(np.float32)
    bias = classifier.intercept_.astype(np.float32)
    total = weights.shape[0]

    graph = helper.make_graph(
        nodes=[
            helper.make_node("MatMul", [INPUT_NAME, "W"], ["scores"], name="matmul"),
            helper.make_node("Add", ["scores", "b"], [OUTPUT_NAME], name="add"),
        ],
        name="scam_classifier",
        inputs=[helper.make_tensor_value_info(INPUT_NAME, TensorProto.FLOAT, [1, total])],
        outputs=[helper.make_tensor_value_info(OUTPUT_NAME, TensorProto.FLOAT, [1, 1])],
        initializer=[
            numpy_helper.from_array(weights, name="W"),
            numpy_helper.from_array(bias, name="b"),
        ],
    )
    # No producer version or timestamp: the same weights must serialize to the
    # same bytes, so a recorded sha256 means something.
    model = helper.make_model(
        graph,
        opset_imports=[helper.make_opsetid("", OPSET)],
        producer_name="aegis-scam-classifier",
    )
    model.ir_version = IR_VERSION
    return model


def check_graph(model: onnx.ModelProto, total: int) -> None:
    """Fail loudly unless the graph is exactly what contract section 9 says.

    `onnx.checker` proves the graph is valid ONNX. It does not prove it is *this*
    graph, so the shape of D3 is asserted too: a third node, a renamed input or a
    batch dimension that is not 1 would all load and run, and produce numbers the
    browser runtime was never written to expect.
    """
    onnx.checker.check_model(model, full_check=True)

    ops = [node.op_type for node in model.graph.node]
    if ops != ["MatMul", "Add"]:
        raise ValueError(f"graph must be MatMul -> Add, got {' -> '.join(ops)}")

    def shape(value: onnx.ValueInfoProto) -> list[int]:
        return [dim.dim_value for dim in value.type.tensor_type.shape.dim]

    [graph_input] = model.graph.input
    [graph_output] = model.graph.output
    if (graph_input.name, shape(graph_input)) != (INPUT_NAME, [1, total]):
        raise ValueError(f"input must be {INPUT_NAME} [1, {total}]")
    if (graph_output.name, shape(graph_output)) != (OUTPUT_NAME, [1, 1]):
        raise ValueError(f"output must be {OUTPUT_NAME} [1, 1]")


def build_manifest(metadata: dict[str, object]) -> dict[str, object]:
    """Contract section 11, filled from the metadata recorded at fit time.

    The feature space is copied from the fit rather than from the current code,
    so a manifest always describes the model it ships with -- not whatever
    `features.py` happens to say on the day it is exported.
    """
    space = metadata["feature_space"]
    if space["featureSet"] != "full":
        raise ValueError(f"only the full feature set is exportable, got {space['featureSet']!r}")
    counts = metadata["features"]
    return {
        "schemaVersion": SCHEMA_VERSION,
        "modelVersion": MODEL_VERSION,
        "classes": [NEGATIVE_LABEL, POSITIVE_LABEL],
        # Metadata is written key-sorted; the manifest follows the contract's order.
        "features": {key: counts[key] for key in ("text", "meta", "total")},
        "charNgrams": space["charNgrams"],
        "wordNgrams": space["wordNgrams"],
        "metaFeatureScale": space["metaFeatureScale"],
        "temperature": UNCALIBRATED_TEMPERATURE,
        "threshold": PLACEHOLDER_THRESHOLD,
    }


def onnx_logits(session, features) -> np.ndarray:
    """Run an ONNX Runtime session over a feature matrix, one `[1, N]` row at a time.

    One row per call because contract section 9 fixes the batch dimension at 1:
    this is how the browser will call the model. `features` may be sparse; each
    row is densified and cast to float32, as the browser's `Float32Array` will be.
    """
    logits = np.empty(features.shape[0], dtype=np.float32)
    for index in range(features.shape[0]):
        row = features[index]
        dense = row.toarray() if hasattr(row, "toarray") else np.asarray(row).reshape(1, -1)
        [output] = session.run([OUTPUT_NAME], {INPUT_NAME: dense.astype(np.float32)})
        logits[index] = output[0, 0]
    return logits


def text_features(pipeline: Pipeline) -> tuple[list[str], list[float]]:
    """The vocabulary in index order, and the IDF value of each key.

    List position is the feature index (contract section 5), so the keys are
    ordered by the index the fitted vectorizer assigned rather than looked up by
    name. IDF stays float64: Python's JSON writes the shortest repr that reads
    back to the same double, so the browser sees exactly what training computed.
    Narrowing to float32 is Milestone 11's change, measured when it is made.
    """
    vectorizer = text_vectorizer(pipeline)
    keys = [""] * len(vectorizer.vocabulary_)
    for key, index in vectorizer.vocabulary_.items():
        keys[index] = key
    return keys, [float(value) for value in vectorizer.idf_]


def _write_json(document: object, path: Path, *, indent: int) -> None:
    text = json.dumps(document, indent=indent, ensure_ascii=False) + "\n"
    path.write_text(text, encoding="utf-8", newline="")


def write_package(
    model: onnx.ModelProto,
    manifest: dict[str, object],
    features: tuple[list[str], list[float]],
    directory: Path,
) -> None:
    """Write the graph, manifest, vocabulary and IDF into `directory`."""
    directory.mkdir(parents=True, exist_ok=True)
    (directory / MODEL_FILE).write_bytes(model.SerializeToString(deterministic=True))
    _write_json(manifest, directory / MANIFEST_FILE, indent=2)
    keys, idf = features
    _write_json(keys, directory / VOCAB_FILE, indent=0)
    _write_json(idf, directory / IDF_FILE, indent=0)
