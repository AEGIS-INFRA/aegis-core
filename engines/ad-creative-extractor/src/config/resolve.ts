import { DEFAULT_CONFIG } from "./defaults";
import type { AegisExtractionConfig, DeepPartial } from "./types";

export function resolveConfig(
  partial?: DeepPartial<AegisExtractionConfig>
): AegisExtractionConfig {
  const detection = {
    ...DEFAULT_CONFIG.detection,
    ...partial?.detection,
  };

  const creativeExtraction = {
    ...DEFAULT_CONFIG.creativeExtraction,
    ...partial?.creativeExtraction,
  };

  if (
    typeof detection.adLikelihoodThreshold !== "number" ||
    detection.adLikelihoodThreshold < 0 ||
    detection.adLikelihoodThreshold > 1
  ) {
    throw new RangeError(
      `adLikelihoodThreshold must be a number in [0, 1], got ${detection.adLikelihoodThreshold}`
    );
  }

  if (typeof creativeExtraction.captureScreenshot !== "boolean") {
    throw new TypeError(
      `captureScreenshot must be a boolean, got ${typeof creativeExtraction.captureScreenshot}`
    );
  }

  return { detection, creativeExtraction };
}
