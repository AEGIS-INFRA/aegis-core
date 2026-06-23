import { clamp } from "../util/clamp";
import { SIGNAL_REGISTRY } from "./signal-registry";

/**
 * Input to the ad-likelihood scorer: a map of signal name → raw value (0–1).
 * Signals absent from the map are treated as 0.
 */
export type FeatureSet = Partial<Record<string, number>>;

export function score(features: FeatureSet): number {
  let positive = 0;
  let negative = 0;

  for (const signal of SIGNAL_REGISTRY) {
    const value = features[signal.name] ?? 0;
    const contribution = value * signal.weight;
    if (signal.kind === "positive") {
      positive += contribution;
    } else {
      negative += contribution;
    }
  }

  return clamp(positive - negative, 0, 1);
}
