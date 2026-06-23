import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { PageObserver } from "./PageObserver";

beforeEach(() => {
  document.body.innerHTML = "";
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Initial scan
// ---------------------------------------------------------------------------
describe("PageObserver — initial scan", () => {
  it("immediately delivers all existing body elements to the callback", () => {
    document.body.innerHTML = `<div id="a"><span id="b"></span></div>`;
    const observer = new PageObserver({ observeMutations: false });
    const received: Element[][] = [];

    observer.start((els) => received.push(els));

    // Initial scan is synchronous — no timer needed
    expect(received.length).toBeGreaterThan(0);
    const flat = received.flat();
    expect(flat.some((el) => el.id === "a")).toBe(true);
    expect(flat.some((el) => el.id === "b")).toBe(true);

    observer.stop();
  });

  it("delivers nothing when body is empty", () => {
    const observer = new PageObserver({ observeMutations: false });
    const received: Element[][] = [];

    observer.start((els) => received.push(els));

    expect(received).toHaveLength(0);
    observer.stop();
  });
});

// ---------------------------------------------------------------------------
// Mutation batching
// ---------------------------------------------------------------------------
describe("PageObserver — mutation batching", () => {
  it("delivers added elements after the debounce window", async () => {
    const observer = new PageObserver({ debounceMs: 100 });
    const received: Element[] = [];

    observer.start((els) => received.push(...els));
    received.length = 0; // clear the initial-scan batch

    const div = document.createElement("div");
    div.id = "late-addition";
    document.body.appendChild(div);

    // Nothing delivered yet — still within debounce window
    expect(received.some((el) => el.id === "late-addition")).toBe(false);

    await vi.advanceTimersByTimeAsync(150);

    expect(received.some((el) => el.id === "late-addition")).toBe(true);
    observer.stop();
  });

  it("batches multiple mutations fired within the debounce window", async () => {
    const observer = new PageObserver({ debounceMs: 50 });
    const flushCount = { value: 0 };

    observer.start(() => flushCount.value++);
    flushCount.value = 0; // ignore initial scan

    for (let i = 0; i < 5; i++) {
      document.body.appendChild(document.createElement("div"));
    }

    // All 5 mutations should arrive in one flush
    await vi.advanceTimersByTimeAsync(100);
    expect(flushCount.value).toBe(1);
    observer.stop();
  });

  it("respects maxBatchSize — splits large pending queues into multiple callbacks", async () => {
    const observer = new PageObserver({ debounceMs: 10, maxBatchSize: 3 });
    const batches: Element[][] = [];

    observer.start((els) => batches.push(els));
    batches.length = 0;

    // Add 7 elements — expect ⌈7/3⌉ = 3 batches
    for (let i = 0; i < 7; i++) {
      const el = document.createElement("div");
      document.body.appendChild(el);
    }

    await vi.advanceTimersByTimeAsync(50);

    expect(batches.length).toBeGreaterThanOrEqual(2);
    expect(batches.every((b) => b.length <= 3)).toBe(true);
    observer.stop();
  });

  it("also delivers descendants of added nodes", async () => {
    const observer = new PageObserver({ debounceMs: 10 });
    const received: Element[] = [];

    observer.start((els) => received.push(...els));
    received.length = 0;

    const parent = document.createElement("div");
    parent.innerHTML = `<span id="child-span"></span>`;
    document.body.appendChild(parent);

    await vi.advanceTimersByTimeAsync(50);

    expect(received.some((el) => el.id === "child-span")).toBe(true);
    observer.stop();
  });
});

// ---------------------------------------------------------------------------
// stop()
// ---------------------------------------------------------------------------
describe("PageObserver — stop", () => {
  it("stops delivering mutations after stop() is called", async () => {
    const observer = new PageObserver({ debounceMs: 10 });
    const received: Element[] = [];

    observer.start((els) => received.push(...els));
    received.length = 0;
    observer.stop();

    document.body.appendChild(document.createElement("div"));
    await vi.advanceTimersByTimeAsync(50);

    expect(received).toHaveLength(0);
  });

  it("can be safely stopped multiple times without throwing", () => {
    const observer = new PageObserver();
    observer.start(() => {});
    expect(() => { observer.stop(); observer.stop(); }).not.toThrow();
  });
});
