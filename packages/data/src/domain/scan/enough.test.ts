import type { Reading, ScanField } from "./target";

import { describe, expect, it } from "vitest";
import { cueFor, hasEnough, TURN_AFTER_MS } from "./enough";

type Key = "name" | "strength" | "quantity";
const FIELDS: readonly ScanField<Key>[] = [
  { key: "name", hint: "", needed: true },
  { key: "strength", hint: "", needed: true },
  { key: "quantity", hint: "" },
];
const NONE_NEEDED = FIELDS.map(({ key, hint }) => ({ key, hint }));
const reading = (values: Reading<Key>["values"]): Reading<Key> => ({ values, unsure: [] });
const PART = reading({ name: "Examplitol", quantity: "30" });
const ALL = reading({ name: "Examplitol", strength: "20 mg" });

describe("enough to hand off", () => {
  it("is every needed field with a value, whatever else is empty", () => {
    expect(hasEnough(FIELDS, PART)).toBe(false);
    expect(hasEnough(FIELDS, ALL)).toBe(true);
  });

  it("is never so for a target that needs no field, which gets no cue either", () => {
    expect(hasEnough(NONE_NEEDED, ALL)).toBe(false);
    expect(cueFor(NONE_NEEDED, ALL, TURN_AFTER_MS * 2, false)).toBeNull();
    expect(cueFor(NONE_NEEDED, PART, TURN_AFTER_MS * 2, false)).toBeNull();
  });
});

describe("the cue", () => {
  it("says to turn only once a needed field has stayed empty a while after the first read", () => {
    expect(cueFor(FIELDS, reading({}), null, false)).toBeNull();
    expect(cueFor(FIELDS, PART, TURN_AFTER_MS - 1, false)).toBeNull();
    expect(cueFor(FIELDS, PART, TURN_AFTER_MS, false)).toBe("turn");
  });

  it("says to turn once a scan, and says enough whether or not it did", () => {
    expect(cueFor(FIELDS, PART, TURN_AFTER_MS * 2, true)).toBeNull();
    expect(cueFor(FIELDS, ALL, 0, false)).toBe("enough");
    expect(cueFor(FIELDS, ALL, TURN_AFTER_MS * 2, true)).toBe("enough");
  });

  it("is never enough while every row seen began cut, and says to turn though each field has a value", () => {
    expect(cueFor(FIELDS, ALL, 0, false, false)).toBeNull();
    expect(cueFor(FIELDS, ALL, TURN_AFTER_MS, false, false)).toBe("turn");
    expect(cueFor(FIELDS, ALL, TURN_AFTER_MS * 2, true, false)).toBeNull();
    expect(cueFor(FIELDS, ALL, TURN_AFTER_MS * 2, true, true)).toBe("enough");
  });
});
