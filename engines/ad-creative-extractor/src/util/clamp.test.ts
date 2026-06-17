import { describe, it, expect } from "vitest";
import { clamp } from "./clamp";

describe("clamp", () => {
  it("returns value when within range", () => {
    expect(clamp(0.5, 0, 1)).toBe(0.5);
  });

  it("clamps to min when below range", () => {
    expect(clamp(-0.1, 0, 1)).toBe(0);
  });

  it("clamps to max when above range", () => {
    expect(clamp(1.1, 0, 1)).toBe(1);
  });

  it("returns min when value equals min", () => {
    expect(clamp(0, 0, 1)).toBe(0);
  });

  it("returns max when value equals max", () => {
    expect(clamp(1, 0, 1)).toBe(1);
  });
});
