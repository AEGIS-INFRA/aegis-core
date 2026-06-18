import { describe, it, expect } from "vitest";
import { nowEpochMs } from "./clock";

describe("nowEpochMs", () => {
  it("returns a positive integer", () => {
    expect(nowEpochMs()).toBeGreaterThan(0);
    expect(Number.isInteger(nowEpochMs())).toBe(true);
  });

  it("is close to Date.now()", () => {
    const before = Date.now();
    const result = nowEpochMs();
    const after = Date.now();
    expect(result).toBeGreaterThanOrEqual(before);
    expect(result).toBeLessThanOrEqual(after);
  });

  it("is non-decreasing across successive calls", () => {
    const first = nowEpochMs();
    const second = nowEpochMs();
    expect(second).toBeGreaterThanOrEqual(first);
  });
});
