import type { AccessMode, SnapshotType, Bounds } from "../contracts";

export interface DetectedEvent {
  adLikelihood: number;
  accessMode: AccessMode;
  placement: Bounds;
}

export interface ExtractedEvent {
  snapshotType: SnapshotType;
  hasText: boolean;
  hasImage: boolean;
  extractionNotes: string[];
}

export interface CreativeEventListener {
  onDetected?(event: DetectedEvent): void;
  onExtracted?(event: ExtractedEvent): void;
}
