import { describe, it, expect, vi, afterEach } from "vitest";
import { SnapshotStore } from "./SnapshotStore";
import type { CreativeSnapshot } from "../contracts";

function makeSnapshot(
  id: string,
  ttlEpochMs?: number
): CreativeSnapshot {
  return {
    candidateId: "cand-1",
    snapshotId: id,
    snapshotType: "metadata_only",
    captureEpochMs: 1000,
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    extractionNotes: [],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
      ...(ttlEpochMs !== undefined && { ttlEpochMs }),
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SnapshotStore", () => {
  it("returns undefined for an unknown id", () => {
    const store = new SnapshotStore();
    expect(store.get("missing")).toBeUndefined();
  });

  it("put and get roundtrip", () => {
    const store = new SnapshotStore();
    const snap = makeSnapshot("snap-1");
    store.put(snap);
    expect(store.get("snap-1")).toBe(snap);
  });

  it("get returns undefined for an expired entry", () => {
    const store = new SnapshotStore();
    store.put(makeSnapshot("snap-exp", Date.now() - 1));
    expect(store.get("snap-exp")).toBeUndefined();
  });

  it("get returns a live entry whose TTL has not passed", () => {
    const store = new SnapshotStore();
    store.put(makeSnapshot("snap-live", Date.now() + 60_000));
    expect(store.get("snap-live")).toBeDefined();
  });

  it("entry with no TTL never expires", () => {
    const store = new SnapshotStore();
    store.put(makeSnapshot("snap-no-ttl"));
    expect(store.get("snap-no-ttl")).toBeDefined();
  });

  it("evict() removes expired entries and leaves live ones", () => {
    const store = new SnapshotStore();
    store.put(makeSnapshot("expired", Date.now() - 1));
    store.put(makeSnapshot("live", Date.now() + 60_000));
    store.put(makeSnapshot("no-ttl"));

    store.evict();

    expect(store.size()).toBe(2);
    expect(store.get("expired")).toBeUndefined();
    expect(store.get("live")).toBeDefined();
    expect(store.get("no-ttl")).toBeDefined();
  });

  it("size() reflects current entry count", () => {
    const store = new SnapshotStore();
    expect(store.size()).toBe(0);
    store.put(makeSnapshot("a"));
    store.put(makeSnapshot("b"));
    expect(store.size()).toBe(2);
  });

  it("putting the same snapshotId twice overwrites the first", () => {
    const store = new SnapshotStore();
    const first = makeSnapshot("dup");
    const second = makeSnapshot("dup");
    store.put(first);
    store.put(second);
    expect(store.get("dup")).toBe(second);
    expect(store.size()).toBe(1);
  });
});
