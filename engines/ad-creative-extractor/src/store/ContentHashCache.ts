import { nowEpochMs } from "../util";

export class ContentHashCache {
  private readonly entries = new Map<string, number>();

  record(hash: string): void {
    this.entries.set(hash, nowEpochMs());
  }

  isFresh(hash: string, windowMs: number): boolean {
    const lastSeen = this.entries.get(hash);
    if (lastSeen === undefined) return false;
    return nowEpochMs() - lastSeen < windowMs;
  }

  clear(): void {
    this.entries.clear();
  }
}
