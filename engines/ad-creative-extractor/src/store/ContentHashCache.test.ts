import { describe, it, expect, vi, afterEach } from "vitest";
import { ContentHashCache } from "./ContentHashCache";

afterEach(() => {
  vi.useRealTimers();
});

describe("ContentHashCache", () => {
  it("unknown hash is not fresh", () => {
    const cache = new ContentHashCache();
    expect(cache.isFresh("abc", 30_000)).toBe(false);
  });

  it("hash is fresh immediately after record()", () => {
    const cache = new ContentHashCache();
    cache.record("abc");
    expect(cache.isFresh("abc", 30_000)).toBe(true);
  });

  it("hash is stale after the window has elapsed", () => {
    vi.useFakeTimers();
    const cache = new ContentHashCache();
    cache.record("abc");
    vi.advanceTimersByTime(30_001);
    expect(cache.isFresh("abc", 30_000)).toBe(false);
  });

  it("hash is still fresh one ms before the window closes", () => {
    vi.useFakeTimers();
    const cache = new ContentHashCache();
    cache.record("abc");
    vi.advanceTimersByTime(29_999);
    expect(cache.isFresh("abc", 30_000)).toBe(true);
  });

  it("record() refreshes the timestamp for an existing hash", () => {
    vi.useFakeTimers();
    const cache = new ContentHashCache();
    cache.record("abc");
    vi.advanceTimersByTime(29_000);
    cache.record("abc");
    vi.advanceTimersByTime(29_000);
    // 29s after second record — still fresh
    expect(cache.isFresh("abc", 30_000)).toBe(true);
  });

  it("different hashes are tracked independently", () => {
    vi.useFakeTimers();
    const cache = new ContentHashCache();
    cache.record("abc");
    vi.advanceTimersByTime(30_001);
    cache.record("xyz");
    expect(cache.isFresh("abc", 30_000)).toBe(false);
    expect(cache.isFresh("xyz", 30_000)).toBe(true);
  });

  it("clear() makes all hashes stale", () => {
    const cache = new ContentHashCache();
    cache.record("abc");
    cache.record("xyz");
    cache.clear();
    expect(cache.isFresh("abc", 30_000)).toBe(false);
    expect(cache.isFresh("xyz", 30_000)).toBe(false);
  });
});
