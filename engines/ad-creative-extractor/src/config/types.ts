export interface DetectionConfig {
  adLikelihoodThreshold: number;
  /** Hard cap on candidates emitted per observer session. Default: 100. */
  maxCandidatesPerView: number;
  /**
   * Under load (emitted >= half the cap), candidates below this score are
   * deferred (skipped). Must be >= adLikelihoodThreshold. Default: 0.65.
   */
  deferBelowScore: number;
}

export interface CreativeExtractionConfig {
  captureScreenshot: boolean;
}

export interface AegisExtractionConfig {
  detection: DetectionConfig;
  creativeExtraction: CreativeExtractionConfig;
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};
