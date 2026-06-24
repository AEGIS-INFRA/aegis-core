import type { AegisExtractionConfig } from "./types";

export const DEFAULT_CONFIG: AegisExtractionConfig = {
  detection: {
    adLikelihoodThreshold: 0.40,
    maxCandidatesPerView: 100,
    deferBelowScore: 0.65,
  },
  creativeExtraction: {
    captureScreenshot: false,
    dedupeWindowMs: 30_000,
  },
};
