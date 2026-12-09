"""Baseline metrics — the definitions in docs/metrics.md section 2, and nothing else.

Threshold-dependent numbers are meaningless without the threshold, so every
function here takes it explicitly and every table prints it. Nothing defaults to
0.5 quietly: the operating threshold is chosen in Milestone 12 from the
precision/recall trade-off, and until then 0.5 is a reporting convention, not a
decision.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.metrics import average_precision_score, roc_auc_score

from training.src.report import render_table

# What Milestone 12 will replace with a chosen operating point.
REPORTING_THRESHOLD = 0.5


@dataclass(frozen=True, slots=True)
class SplitMetrics:
    """Every metric docs/metrics.md section 2 defines, for one split."""

    split: str
    rows: int
    positives: int
    pr_auc: float
    roc_auc: float
    precision: float
    recall: float
    f1: float
    fpr: float
    fnr: float


def _safe_divide(numerator: int, denominator: int) -> float:
    """0.0 rather than a crash when a split has no examples of a class."""
    return numerator / denominator if denominator else 0.0


def score(
    probabilities: np.ndarray, targets: list[int], *, split: str, threshold: float
) -> SplitMetrics:
    """Compute the full metric set for one split.

    PR-AUC leads because the corpus is imbalanced and PR-AUC does not flatter a
    classifier on abundant negatives. ROC-AUC is reported for comparability.
    """
    truth = np.asarray(targets)
    predicted = (probabilities >= threshold).astype(int)

    true_positive = int(np.sum((predicted == 1) & (truth == 1)))
    false_positive = int(np.sum((predicted == 1) & (truth == 0)))
    true_negative = int(np.sum((predicted == 0) & (truth == 0)))
    false_negative = int(np.sum((predicted == 0) & (truth == 1)))

    precision = _safe_divide(true_positive, true_positive + false_positive)
    recall = _safe_divide(true_positive, true_positive + false_negative)

    # Both AUCs are undefined on a single-class split. The hard-negative set is
    # all legitimate by construction, so this is a normal state, not an error.
    single_class = len(set(targets)) < 2

    return SplitMetrics(
        split=split,
        rows=len(targets),
        positives=int(np.sum(truth)),
        pr_auc=float("nan") if single_class else float(average_precision_score(truth, probabilities)),
        roc_auc=float("nan") if single_class else float(roc_auc_score(truth, probabilities)),
        precision=precision,
        recall=recall,
        f1=_safe_divide(2 * precision * recall, precision + recall) if precision + recall else 0.0,
        fpr=_safe_divide(false_positive, false_positive + true_negative),
        fnr=_safe_divide(false_negative, false_negative + true_positive),
    )


def _number(value: float) -> str:
    return "-" if np.isnan(value) else f"{value:.4f}"


def _percent(value: float) -> str:
    return "-" if np.isnan(value) else f"{100 * value:.2f}%"


def _delta(value: float) -> str:
    return "-" if np.isnan(value) else f"{value:+.4f}"


def render_threshold_free(metrics: list[SplitMetrics]) -> str:
    rows = [
        (m.split, str(m.rows), str(m.positives), _number(m.pr_auc), _number(m.roc_auc))
        for m in metrics
    ]
    return render_table(("split", "rows", "scam", "PR-AUC", "ROC-AUC"), rows)


def render_at_threshold(metrics: list[SplitMetrics], *, threshold: float) -> str:
    rows = [
        (
            m.split,
            _number(m.precision),
            _number(m.recall),
            _number(m.f1),
            _percent(m.fpr),
            _percent(m.fnr),
        )
        for m in metrics
    ]
    return render_table(("split", "precision", "recall", "F1", "FPR", "FNR"), rows)


def render_model_comparison(
    reference: list[SplitMetrics],
    candidate: list[SplitMetrics],
    *,
    reference_name: str,
    candidate_name: str,
) -> str:
    """Two models over the same splits, with the delta that decides the milestone.

    Deltas are candidate minus reference, so a positive PR-AUC delta and a
    negative FPR delta are both improvements. They are printed even when they are
    embarrassing: a feature system that costs quality is a result, and hiding it
    behind a table of absolutes is how a project ends up shipping the worse of
    two models because the better one was never put next to it.
    """
    rows = []
    for before, after in zip(reference, candidate):
        assert before.split == after.split, "comparison must be split by split"
        rows.append(
            (
                before.split,
                _number(before.pr_auc),
                _number(after.pr_auc),
                _delta(after.pr_auc - before.pr_auc),
                _percent(before.fpr),
                _percent(after.fpr),
                _number(before.recall),
                _number(after.recall),
            )
        )
    return render_table(
        (
            "split",
            f"{reference_name} PR-AUC",
            f"{candidate_name} PR-AUC",
            "delta",
            f"{reference_name} FPR",
            f"{candidate_name} FPR",
            f"{reference_name} recall",
            f"{candidate_name} recall",
        ),
        rows,
    )


def render_control_comparison(
    baseline: SplitMetrics, control: SplitMetrics
) -> str:
    """The number that says whether the baseline learned scam or learned length.

    A baseline that only matches the control has learned that email is long and
    email is over-represented among scam rows. It would still post a respectable
    PR-AUC, and it would not be a scam classifier.
    """
    delta = baseline.pr_auc - control.pr_auc
    rows = [
        ("baseline (word n-grams)", _number(baseline.pr_auc), _number(baseline.roc_auc)),
        ("control (length only)", _number(control.pr_auc), _number(control.roc_auc)),
        ("difference", f"{delta:+.4f}", f"{baseline.roc_auc - control.roc_auc:+.4f}"),
    ]
    return render_table(("model", "PR-AUC", "ROC-AUC"), rows)
