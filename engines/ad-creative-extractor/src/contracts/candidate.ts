import type { AccessMode } from "./access-mode";

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CoordinateSpace = "viewport" | "page";

export interface CandidateSignal {
  name: string;
  value: number;
  weight: number;
  contribution: number;
  explanation: string;
}

export interface AdCandidate {
  candidateId: string;
  adLikelihood: number;
  accessMode: AccessMode;
  bounds: Bounds;
  coordinateSpace: CoordinateSpace;
  signals: CandidateSignal[];
  source: {
    tagName?: string;
    nodeRole?: string;
    frameOriginHint?: string;
    discoveredAtEpochMs: number;
  };
}
