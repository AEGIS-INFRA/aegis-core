"""Calibration — docs/metrics.md section 4: ECE, and temperature scaling.

Both work on logits and targets alone, so they measure whatever produced the
logits. That is the point of D6: calibration is measured and fitted on the
outputs of the artifact that ships, not on the pipeline it came from.
"""

from __future__ import annotations

import numpy as np
from scipy.optimize import minimize_scalar

# metrics.md section 4. Reported with every ECE, because ECE is not comparable
# across binnings.
ECE_BINS = 15

# A temperature outside this range would mean the logits are nearly constant or
# wildly overconfident; either is a bug to look at, not a value to ship.
TEMPERATURE_BOUNDS = (0.05, 20.0)


def probabilities(logits: np.ndarray, temperature: float) -> np.ndarray:
    """Contract section 10: `sigmoid(logit / temperature)`, in float64."""
    return 1.0 / (1.0 + np.exp(-np.asarray(logits, dtype=np.float64) / temperature))


def expected_calibration_error(probs: np.ndarray, targets: np.ndarray, bins: int = ECE_BINS) -> float:
    """`sum_b (n_b / N) * |positive rate(b) - mean probability(b)|` over equal-width bins.

    Bin `b` holds `[b / bins, (b + 1) / bins)`, except that the last bin also
    holds 1.0. Empty bins contribute nothing.
    """
    probs = np.asarray(probs, dtype=np.float64)
    targets = np.asarray(targets, dtype=np.float64)
    if probs.shape != targets.shape or probs.size == 0:
        raise ValueError(f"need matching, non-empty arrays; got {probs.shape} and {targets.shape}")

    index = np.minimum((probs * bins).astype(int), bins - 1)
    error = 0.0
    for b in range(bins):
        members = index == b
        if members.any():
            error += members.sum() * abs(targets[members].mean() - probs[members].mean())
    return float(error / probs.size)


def negative_log_likelihood(logits: np.ndarray, targets: np.ndarray, temperature: float) -> float:
    """Mean binary log-loss of `sigmoid(logit / temperature)`.

    Written as `log(1 + exp(-s * z / T))` with `s = +1` for scam and `-1` for
    legitimate, through `logaddexp`, so confident logits cannot overflow or take
    the log of zero.
    """
    signs = np.where(np.asarray(targets) == 1, 1.0, -1.0)
    scaled = signs * np.asarray(logits, dtype=np.float64) / temperature
    return float(np.mean(np.logaddexp(0.0, -scaled)))


def fit_temperature(logits: np.ndarray, targets: np.ndarray) -> float:
    """The single scalar `T` minimizing log-loss on these logits.

    Log-loss is convex in `1 / T`, so a bounded scalar search finds the one
    minimum. Fails rather than returning a value pinned to a bound, which would
    mean the true optimum lies outside the range a sane model reaches.
    """
    low, high = TEMPERATURE_BOUNDS
    result = minimize_scalar(
        lambda t: negative_log_likelihood(logits, targets, t),
        bounds=TEMPERATURE_BOUNDS,
        method="bounded",
        options={"xatol": 1e-6},
    )
    if not result.success:
        raise RuntimeError(f"temperature fit did not converge: {result.message}")
    temperature = float(result.x)
    if min(temperature - low, high - temperature) < 1e-3:
        raise RuntimeError(f"temperature {temperature:.4f} is at a bound of {TEMPERATURE_BOUNDS}")
    return temperature
