import type { CandidateSignal } from "../contracts";
import { clamp } from "../util/clamp";
import { SIGNAL_REGISTRY } from "./signal-registry";

/**
 * Input to the ad-likelihood scorer: a map of signal name → raw value (0–1).
 * Signals absent from the map are treated as 0.
 */
export type FeatureSet = Partial<Record<string, number>>;

export interface ScoringResult {
  score: number;
  signals: CandidateSignal[];
}

export function scoreWithBreakdown(features: FeatureSet): ScoringResult {
  let positive = 0;
  let negative = 0;
  const signals: CandidateSignal[] = [];

  for (const signal of SIGNAL_REGISTRY) {
    const value = features[signal.name] ?? 0;
    if (value === 0) continue;

    const magnitude = value * signal.weight;
    const contribution = signal.kind === "positive" ? magnitude : -magnitude;

    signals.push({
      name: signal.name,
      value,
      weight: signal.weight,
      contribution,
      explanation:
        signal.kind === "positive"
          ? `${signal.name} raised ad likelihood by ${magnitude.toFixed(2)}`
          : `${signal.name} lowered ad likelihood by ${magnitude.toFixed(2)}`,
    });

    if (signal.kind === "positive") {
      positive += magnitude;
    } else {
      negative += magnitude;
    }
  }

  return { score: clamp(positive - negative, 0, 1), signals };
}

export function score(features: FeatureSet): number {
  return scoreWithBreakdown(features).score;
}
