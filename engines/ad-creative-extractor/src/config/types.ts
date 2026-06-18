export interface DetectionConfig {
  adLikelihoodThreshold: number;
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
