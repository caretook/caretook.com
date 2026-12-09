import { describe, expect, it } from "vitest";
import {
  MEDICATION_TYPE_GROUPS,
  MEDICATION_TYPES,
  TYPE_NOT_SET,
  medicationTypeLabel,
} from "./medicationTypeDisplay";

describe("medication type wording", () => {
  it("words every type, says one not set is not set, and prints the unset group last", () => {
    for (const type of MEDICATION_TYPES) {
      expect(medicationTypeLabel(type)).toBeTruthy();
    }
    expect(medicationTypeLabel(null)).toBe(TYPE_NOT_SET);
    expect(medicationTypeLabel(undefined)).toBe(TYPE_NOT_SET);
    expect(MEDICATION_TYPE_GROUPS).toEqual([...MEDICATION_TYPES, null]);
  });
});
