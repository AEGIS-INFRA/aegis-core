import type { AegisExtractionConfig } from "./types";

export const DEFAULT_CONFIG: AegisExtractionConfig = {
  detection: {
    adLikelihoodThreshold: 0.40,
  },
  creativeExtraction: {
    captureScreenshot: false,
  },
};
