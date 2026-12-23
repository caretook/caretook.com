import { describe, expect, it } from "vitest";
import { placeNameMap, placeNames } from "./providerPlaces";

const place = (id: string, name: string, deletedAt: string | null = null) => ({
  id,
  type: "practice",
  name,
  deletedAt,
});
const names = placeNameMap([
  place("w", "Westside Family Medicine"),
  place("m", "mercy General Hospital"),
  place("gone", "Closed Clinic", "2026-11-01T00:00:00Z"),
  { id: "p", type: "clinician", name: "Dr. Samuel Patel" },
]);

describe("placeNames", () => {
  it("is null for none, one place's name, and several A to Z, whatever their case", () => {
    expect(placeNames({ placeIds: [] }, names)).toBeNull();
    expect(placeNames({ placeIds: ["w"] }, names)).toBe("Westside Family Medicine");
    expect(placeNames({ placeIds: ["w", "m"] }, names)).toBe(
      "mercy General Hospital, Westside Family Medicine",
    );
  });

  it("leaves out a deleted place, and anyone who isn't a place", () => {
    expect(placeNames({ placeIds: ["gone", "w", "p"] }, names)).toBe("Westside Family Medicine");
    expect(placeNames({ placeIds: ["gone"] }, names)).toBeNull();
  });
});
