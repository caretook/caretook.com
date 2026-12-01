import { describe, expect, it } from "vitest";
import { canAddNamed } from "./withProviders";

const all = [
  { name: "Dr. Samuel Patel", deletedAt: null },
  { name: "Dr. Gone", deletedAt: "2026-11-01T00:00:00.000Z" },
];

describe("canAddNamed", () => {
  it("offers a new name, not an empty one or one that's there (any case)", () => {
    expect(canAddNamed(all, "Dr. New")).toBe(true);
    expect(canAddNamed(all, "  ")).toBe(false);
    expect(canAddNamed(all, "dr. samuel patel ")).toBe(false);
  });

  it("offers a deleted provider's name again", () => {
    expect(canAddNamed(all, "Dr. Gone")).toBe(true);
  });
});
