export type SignalKind = "positive" | "negative";

export interface SignalDefinition {
  name: string;
  /** Contribution magnitude (always > 0); sign is determined by kind. */
  weight: number;
  kind: SignalKind;
}

export const SIGNAL_REGISTRY: readonly SignalDefinition[] = [
  { name: "explicit_disclosure_label", weight: 0.45, kind: "positive" },
  { name: "ad_attr_tokens",            weight: 0.20, kind: "positive" },
  { name: "cross_origin_iframe",       weight: 0.20, kind: "positive" },
  { name: "recommendation_language",   weight: 0.18, kind: "positive" },
  { name: "promotional_language",      weight: 0.25, kind: "positive" },
  { name: "weak_disclosure_label",     weight: 0.25, kind: "positive" },
  { name: "cta_density",               weight: 0.20, kind: "positive" },
  { name: "sticky_placement",          weight: 0.10, kind: "positive" },
  { name: "standard_ad_dimensions",    weight: 0.08, kind: "positive" },
  { name: "late_mutation",             weight: 0.08, kind: "positive" },
  { name: "editorial_marker_penalty",  weight: 0.25, kind: "negative" },
  { name: "nav_or_header_penalty",     weight: 0.20, kind: "negative" },
];
