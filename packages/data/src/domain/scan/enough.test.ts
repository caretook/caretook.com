import type { Reading, ScanField } from "./target";

import { describe, expect, it } from "vitest";
import {
  CHECK_AFTER_MS,
  cueFor,
  ENOUGH_AFTER_MS,
  ENOUGH_STEADY_MS,
  hasEnough,
  needsTurn,
  TURN_AFTER_MS,
  turnHelps,
} from "./enough";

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

  it("is not so while a needed field's value is in doubt", () => {
    const doubted = { ...ALL, doubt: ["strength"] as const };
    expect(hasEnough(FIELDS, doubted)).toBe(false);
    expect(hasEnough(FIELDS, { ...ALL, doubt: ["quantity"] })).toBe(true);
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

  it("asks for a turn over a doubt only when a needed field's row was cut, and has stood so a while", () => {
    const doubted = { ...ALL, doubt: ["strength"] as const };
    const cut = { ...doubted, cut: ["strength"] as const };
    // A doubt a turn doesn't cure asks for nothing, and is never enough.
    expect(needsTurn(FIELDS, doubted)).toBe(false);
    expect(cueFor(FIELDS, doubted, at(TURN_AFTER_MS * 2))).toBeNull();
    expect(needsTurn(FIELDS, cut)).toBe(true);
    expect(needsTurn(FIELDS, { ...ALL, doubt: ["quantity"], cut: ["quantity"] })).toBe(false);
    expect(cueFor(FIELDS, cut, { ...at(TURN_AFTER_MS * 2), cutMs: TURN_AFTER_MS - 1 })).toBeNull();
    expect(cueFor(FIELDS, cut, { ...at(TURN_AFTER_MS * 2), cutMs: TURN_AFTER_MS })).toBe("turn");
    expect(cueFor(FIELDS, cut, { ...at(TURN_AFTER_MS * 2, true), cutMs: TURN_AFTER_MS })).toBeNull();
    expect(cueFor(FIELDS, cut, { ...at(TURN_AFTER_MS - 1), cutMs: TURN_AFTER_MS })).toBeNull();
  });

  it("is worth showing only while a turn would still help", () => {
    expect(turnHelps(FIELDS, PART)).toBe(true);
    expect(turnHelps(FIELDS, { ...ALL, doubt: ["strength"], cut: ["strength"] })).toBe(true);
    expect(turnHelps(FIELDS, { ...ALL, doubt: ["strength"] })).toBe(false);
    expect(turnHelps(FIELDS, ALL)).toBe(false);
  });

  it("waits for the needed values to stand a moment before it says enough, and asks for no turn meanwhile", () => {
    expect(cueFor(FIELDS, ALL, { ...at(TURN_AFTER_MS * 2), steadyMs: ENOUGH_STEADY_MS - 1 })).toBeNull();
    expect(cueFor(FIELDS, ALL, { ...at(TURN_AFTER_MS * 2), steadyMs: ENOUGH_STEADY_MS })).toBe("enough");
  });

  it("says to stop and check once every needed field has stood filled a good while with a doubt left, never enough", () => {
    const doubted: Reading<Key> = { ...ALL, doubt: ["strength"] };
    const long = { sinceFirstReadMs: 9000, shownTurn: true };
    expect(cueFor(FIELDS, doubted, { ...long, steadyMs: CHECK_AFTER_MS - 1 })).toBeNull();
    expect(cueFor(FIELDS, doubted, { ...long, steadyMs: CHECK_AFTER_MS })).toBe("check");
    // A cut row a turn has not cured in that time is the person's to check too.
    expect(cueFor(FIELDS, { ...doubted, cut: ["strength"] }, { ...long, steadyMs: CHECK_AFTER_MS })).toBe(
      "check",
    );
    // The doubt gone, it is enough; a needed field empty, it is never "check".
    expect(cueFor(FIELDS, ALL, { ...long, steadyMs: CHECK_AFTER_MS })).toBe("enough");
    expect(cueFor(FIELDS, { ...PART, doubt: ["name"] }, { ...long, steadyMs: CHECK_AFTER_MS })).toBeNull();
  });
});
