"""The linear model as an ONNX graph, and the manifest that travels with it.

Contract section 9 fixes the graph: `features [1, N] -> MatMul -> Add -> logit
[1, 1]`, in two precisions. FP32 stores the weights as float32. INT8 stores them
as int8 with one scale, and `Cast -> Mul` on those initializers turns them back
into float32 weights before the same `MatMul -> Add`: the input, the output and
the arithmetic on the features are unchanged. Both are built here by hand from `coef_` and `intercept_` rather than
converted with skl2onnx, because a converter exports the whole pipeline --
vectorizer, probability output, ZipMap -- and D3 keeps everything before the
logit in TypeScript. Two nodes are easier to write than to strip.

Contract section 11 fixes the manifest. Every value in it is read from the
fitted model's metadata, except `temperature` and `threshold`. Export writes
temperature 1.0; `training.scripts.calibrate` then fits it against the graph
that ships (D6) and writes it in. The threshold stays the reporting convention
until Milestone 12 chooses an operating point.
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
INT8_MODEL_FILE = "model.int8.onnx"
PRECISIONS = {"fp32": MODEL_FILE, "int8": INT8_MODEL_FILE}

# The precision the browser runs, and so the one calibration is fitted on (D6).
# Milestone 9 measured INT8 against FP32: identical test PR-AUC, no test label
# changes, two more hard-negative false positives of 249, a quarter the size.
DEPLOYED_PRECISION = "int8"

# Contract asset name for the graph the browser loads: a copy of the deployed
# precision's file, so the Worker never needs to know which precision ships.
DEPLOYED_MODEL_FILE = "model.onnx"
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
MODEL_VERSION = "0.9.0"

# Contract section 10: 1.0 reduces `sigmoid(logit / temperature)` to a plain
# sigmoid, which is correct for an uncalibrated model; `calibrate` replaces it.
# The threshold is the reporting convention every milestone so far has used,
# kept until Milestone 12 chooses an operating point.
UNCALIBRATED_TEMPERATURE = 1.0
PLACEHOLDER_THRESHOLD = REPORTING_THRESHOLD


def quantize_weights(weights: np.ndarray) -> tuple[np.ndarray, np.float32]:
    """Symmetric int8 with one scale for every weight, no zero point.

    `scale = max|w| / 127`, so the largest weight maps to +/-127 and -128 is
    never used, keeping the range symmetric. One scale is enough here because
    the text and structural blocks peak at similar magnitudes; a per-block scale
    would buy precision for neither. Rounding is NumPy's, half to even, so the
    same weights always quantize to the same bytes.
    """
    scale = np.float32(np.max(np.abs(weights)) / 127)
    quantized = np.clip(np.round(weights / scale), -127, 127).astype(np.int8)
    return quantized, scale


def build_graph(pipeline: Pipeline, precision: str = "fp32") -> onnx.ModelProto:
    """`features -> MatMul(W) -> Add(b) -> logit`, from a fitted binary pipeline.

    scikit-learn's binary `coef_` is `(1, N)` and `intercept_` is `(1,)`, so `W`
    is the transposed coefficient row. For FP32 both are cast to float32 here,
    once: this cast is the only numerical difference between the graph and the
    pipeline it came from, and `training.scripts.parity` measures it.

    For INT8, `W` is stored quantized and decoded inside the graph by `Cast` to
    float32 and `Mul` by the scale. Not `DequantizeLinear`: ONNX Runtime keeps
    that node out of constant folding and, at its default optimization level,
    fuses it with the `MatMul` into a kernel that quantizes the features too --
    up to 0.095 off in the logit, and only in some runtimes (ORT Web stays
    exact). `Cast -> Mul` on initializers is ordinary constant arithmetic: every
    runtime folds it into a float32 `W` at load, so the INT8 model computes
    exactly what its dequantized weights say, wherever it runs. The bias stays
    float32: it is one number, and quantizing it saves three bytes.
    """
    classifier = pipeline.named_steps["clf"]
    weights = classifier.coef_.T.astype(np.float32)
    bias = classifier.intercept_.astype(np.float32)
    total = weights.shape[0]

    nodes = [
        helper.make_node("MatMul", [INPUT_NAME, "W"], ["scores"], name="matmul"),
        helper.make_node("Add", ["scores", "b"], [OUTPUT_NAME], name="add"),
    ]
    if precision == "fp32":
        initializer = [numpy_helper.from_array(weights, name="W")]
    elif precision == "int8":
        quantized, scale = quantize_weights(classifier.coef_.T)
        nodes[:0] = [
            helper.make_node("Cast", ["W_quantized"], ["W_unscaled"], to=TensorProto.FLOAT, name="cast"),
            helper.make_node("Mul", ["W_unscaled", "W_scale"], ["W"], name="scale"),
        ]
        initializer = [
            numpy_helper.from_array(quantized, name="W_quantized"),
            numpy_helper.from_array(np.array(scale, dtype=np.float32), name="W_scale"),
        ]
    else:
        raise ValueError(f"precision must be one of {sorted(PRECISIONS)}, got {precision!r}")

    graph = helper.make_graph(
        nodes=nodes,
        name="scam_classifier",
        inputs=[helper.make_tensor_value_info(INPUT_NAME, TensorProto.FLOAT, [1, total])],
        outputs=[helper.make_tensor_value_info(OUTPUT_NAME, TensorProto.FLOAT, [1, 1])],
        initializer=[*initializer, numpy_helper.from_array(bias, name="b")],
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
    graph, so the shape of D3 is asserted too: an extra node, a renamed input or
    a batch dimension that is not 1 would all load and run, and produce numbers
    the browser runtime was never written to expect. The INT8 form adds
    `Cast -> Mul`, and only on the stored weights: an int8 initializer and a
    scalar float32 scale in, `W` out, nothing that touches the features.
    """
    onnx.checker.check_model(model, full_check=True)

    ops = [node.op_type for node in model.graph.node]
    if ops == ["Cast", "Mul", "MatMul", "Add"]:
        cast, scale = model.graph.node[0], model.graph.node[1]
        stored = {tensor.name: tensor for tensor in model.graph.initializer}
        to = next((a.i for a in cast.attribute if a.name == "to"), None)
        if list(cast.input) != ["W_quantized"] or list(cast.output) != ["W_unscaled"] or to != TensorProto.FLOAT:
            raise ValueError("Cast must turn W_quantized into float32 W_unscaled")
        if list(scale.input) != ["W_unscaled", "W_scale"] or list(scale.output) != ["W"]:
            raise ValueError("Mul must scale W_unscaled by W_scale into W")
        if "W_quantized" not in stored or stored["W_quantized"].data_type != TensorProto.INT8:
            raise ValueError("W_quantized must be an int8 initializer")
        if "W_scale" not in stored or stored["W_scale"].data_type != TensorProto.FLOAT or list(stored["W_scale"].dims):
            raise ValueError("W_scale must be a float32 scalar initializer: one scale for every weight")
    elif ops != ["MatMul", "Add"]:
        raise ValueError(f"graph must be MatMul -> Add, optionally after Cast -> Mul on the weights; got {' -> '.join(ops)}")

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


def update_manifest(directory: Path, **values: object) -> dict[str, object]:
    """Replace existing manifest fields in place, keeping the contract's key order.

    Refuses a key the manifest does not already have: adding a field changes the
    manifest's shape, which is a `schemaVersion` change, not an update.
    """
    path = directory / MANIFEST_FILE
    manifest = json.loads(path.read_text(encoding="utf-8"))
    unknown = sorted(set(values) - set(manifest))
    if unknown:
        raise KeyError(f"{MANIFEST_FILE} has no field {', '.join(unknown)}")
    manifest.update(values)
    _write_json(manifest, path, indent=2)
    return manifest


def write_package(
    models: dict[str, onnx.ModelProto],
    manifest: dict[str, object],
    features: tuple[list[str], list[float]],
    directory: Path,
) -> None:
    """Write each graph under its file name, the manifest, vocabulary and IDF into `directory`."""
    directory.mkdir(parents=True, exist_ok=True)
    for name, model in models.items():
        (directory / name).write_bytes(model.SerializeToString(deterministic=True))
    _write_json(manifest, directory / MANIFEST_FILE, indent=2)
    keys, idf = features
    _write_json(keys, directory / VOCAB_FILE, indent=0)
    _write_json(idf, directory / IDF_FILE, indent=0)
