export type SignalKind = "positive" | "negative";

export interface SignalDefinition {
  name: string;
  /** Contribution magnitude (always > 0); sign is determined by kind. */
  weight: number;
  kind: SignalKind;
}
