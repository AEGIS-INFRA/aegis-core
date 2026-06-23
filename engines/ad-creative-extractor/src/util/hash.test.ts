import { describe, it, expect } from "vitest";
import { contentHash } from "./hash";

describe("contentHash", () => {
  it("returns the same hash for the same input", () => {
    expect(contentHash("hello")).toBe(contentHash("hello"));
  });

  it("returns different hashes for different inputs", () => {
    expect(contentHash("hello")).not.toBe(contentHash("world"));
  });

  it("returns an 8-character hex string", () => {
    expect(contentHash("test")).toMatch(/^[0-9a-f]{8}$/);
  });

  it("is sensitive to input order", () => {
    expect(contentHash("ab")).not.toBe(contentHash("ba"));
  });

  it("handles an empty string without throwing", () => {
    expect(() => contentHash("")).not.toThrow();
    expect(contentHash("")).toMatch(/^[0-9a-f]{8}$/);
  });

  it("is stable across calls — same input always produces the same hash", () => {
    const input = "candidateId:300x250:https://ads.example.com";
    const results = Array.from({ length: 10 }, () => contentHash(input));
    expect(new Set(results).size).toBe(1);
  });
});
