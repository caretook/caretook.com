import type { Reading, ScanField } from "./target";

import { describe, expect, it } from "vitest";
import { cueFor, ENOUGH_AFTER_MS, ENOUGH_STEADY_MS, hasEnough, TURN_AFTER_MS } from "./enough";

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

const at = (sinceFirstReadMs: number | null, shownTurn = false) => ({ sinceFirstReadMs, shownTurn });

describe("enough to hand off", () => {
  it("is every needed field with a value, whatever else is empty", () => {
    expect(hasEnough(FIELDS, PART)).toBe(false);
    expect(hasEnough(FIELDS, ALL)).toBe(true);
  });

  it("is not so while a needed field's value is in doubt, and the cue is then to turn", () => {
    const doubted = { ...ALL, doubt: ["strength"] as const };
    expect(hasEnough(FIELDS, doubted)).toBe(false);
    expect(hasEnough(FIELDS, { ...ALL, doubt: ["quantity"] })).toBe(true);
    expect(cueFor(FIELDS, doubted, at(TURN_AFTER_MS))).toBe("turn");
  });

  it("is never so for a target that needs no field, which gets no cue either", () => {
    expect(hasEnough(NONE_NEEDED, ALL)).toBe(false);
    expect(cueFor(NONE_NEEDED, ALL, at(TURN_AFTER_MS * 2))).toBeNull();
    expect(cueFor(NONE_NEEDED, PART, at(TURN_AFTER_MS * 2))).toBeNull();
  });
});

describe("the cue", () => {
  it("says to turn only once a needed field has stayed empty a while after the first read", () => {
    expect(cueFor(FIELDS, reading({}), at(null))).toBeNull();
    expect(cueFor(FIELDS, PART, at(TURN_AFTER_MS - 1))).toBeNull();
    expect(cueFor(FIELDS, PART, at(TURN_AFTER_MS))).toBe("turn");
  });

  it("says to turn once a scan, and says enough whether or not it did", () => {
    expect(cueFor(FIELDS, PART, at(TURN_AFTER_MS * 2, true))).toBeNull();
    expect(cueFor(FIELDS, ALL, at(ENOUGH_AFTER_MS - 1))).toBeNull();
    expect(cueFor(FIELDS, ALL, at(ENOUGH_AFTER_MS))).toBe("enough");
    expect(cueFor(FIELDS, ALL, at(TURN_AFTER_MS * 2, true))).toBe("enough");
  });

  it("is never enough while every row seen began cut, and says to turn though each field has a value", () => {
    const cut = { startsSeen: false };
    expect(cueFor(FIELDS, ALL, { ...at(0), ...cut })).toBeNull();
    expect(cueFor(FIELDS, ALL, { ...at(TURN_AFTER_MS), ...cut })).toBe("turn");
    expect(cueFor(FIELDS, ALL, { ...at(TURN_AFTER_MS * 2, true), ...cut })).toBeNull();
    expect(cueFor(FIELDS, ALL, { ...at(TURN_AFTER_MS * 2, true), startsSeen: true })).toBe("enough");
  });

  it("waits for the needed values to stand a moment before it says enough, and asks for no turn meanwhile", () => {
    expect(cueFor(FIELDS, ALL, { ...at(TURN_AFTER_MS * 2), steadyMs: ENOUGH_STEADY_MS - 1 })).toBeNull();
    expect(cueFor(FIELDS, ALL, { ...at(TURN_AFTER_MS * 2), steadyMs: ENOUGH_STEADY_MS })).toBe("enough");
  });
});
