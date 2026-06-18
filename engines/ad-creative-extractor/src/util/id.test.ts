import { describe, it, expect } from "vitest";
import { newEphemeralId } from "./id";

describe("newEphemeralId", () => {
  it("returns a string with the eph_ prefix", () => {
    expect(newEphemeralId()).toMatch(/^eph_/);
  });

  it("returns a unique value on every call", () => {
    const ids = Array.from({ length: 20 }, () => newEphemeralId());
    const unique = new Set(ids);
    expect(unique.size).toBe(20);
  });

  it("contains a valid UUID after the prefix", () => {
    const id = newEphemeralId();
    const uuid = id.slice("eph_".length);
    expect(uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    );
  });
});
