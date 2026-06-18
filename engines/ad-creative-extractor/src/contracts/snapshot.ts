import type { SnapshotType } from "./snapshot-type";
import type { Bounds } from "./candidate";

export interface SnapshotPrivacy {
  localOnly: boolean;
  containsRawDom: boolean;
  containsScreenshot: boolean;
  ttlEpochMs?: number;
}

export interface VisualCapture {
  localRef: string;
  width: number;
  height: number;
  format: "png" | "jpeg" | "webp";
}

export interface CreativeSnapshot {
  candidateId: string;
  snapshotId: string;
  snapshotType: SnapshotType;
  captureEpochMs: number;
  bounds: Bounds;
  domText?: string;
  accessibleText?: string;
  linkUrls?: string[];
  imageRefs?: string[];
  visualCapture?: VisualCapture;
  extractionNotes: string[];
  privacy: SnapshotPrivacy;
}
