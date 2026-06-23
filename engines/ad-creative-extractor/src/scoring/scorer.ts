/**
 * Input to the ad-likelihood scorer: a map of signal name → raw value (0–1).
 * Signals absent from the map are treated as 0.
 */
export type FeatureSet = Partial<Record<string, number>>;
