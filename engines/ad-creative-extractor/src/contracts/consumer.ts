import type { AdCandidate } from "./candidate";
import type { CreativeSnapshot } from "./snapshot";

export interface CreativeSnapshotConsumer {
  handle(snapshot: CreativeSnapshot, candidate: AdCandidate): void | Promise<void>;
}
