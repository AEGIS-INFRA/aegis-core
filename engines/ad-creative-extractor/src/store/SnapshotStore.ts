import type { CreativeSnapshot } from "../contracts";
import { nowEpochMs } from "../util";

export class SnapshotStore {
  private readonly entries = new Map<string, CreativeSnapshot>();

  put(snapshot: CreativeSnapshot): void {
    this.entries.set(snapshot.snapshotId, snapshot);
  }

  get(snapshotId: string): CreativeSnapshot | undefined {
    const snapshot = this.entries.get(snapshotId);
    if (snapshot === undefined) return undefined;
    const ttl = snapshot.privacy.ttlEpochMs;
    if (ttl !== undefined && ttl < nowEpochMs()) {
      this.entries.delete(snapshotId);
      return undefined;
    }
    return snapshot;
  }

  evict(): void {
    const now = nowEpochMs();
    for (const [id, snapshot] of this.entries) {
      const ttl = snapshot.privacy.ttlEpochMs;
      if (ttl !== undefined && ttl < now) {
        this.entries.delete(id);
      }
    }
  }

  size(): number {
    return this.entries.size;
  }
}
