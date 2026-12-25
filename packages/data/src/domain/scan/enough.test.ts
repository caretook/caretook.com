import type { Reading, ScanField } from "./target";

import { describe, expect, it } from "vitest";
import {
  CHECK_AFTER_MS,
  cueFor,
  cueStep,
  ENOUGH_AFTER_MS,
  ENOUGH_STEADY_MS,
  hasEnough,
  needsTurn,
  NOT_CUED,
  QUIET_MS,
  readOn,
  STOP_AFTER_MS,
  STOP_AGAIN_AFTER_MS,
  STOP_AT_MOST_MS,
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

describe("a scan's cue over its readings", () => {
  /** The cue after each reading, one every 200 ms from `from`. */
  const over = (readings: readonly Reading<Key>[], was = NOT_CUED, from = 0) => {
    let cued = was;
    const shown = readings.map((one, i) => {
      const step = cueStep(FIELDS, one, cued, from + i * 200);
      cued = step.cued;
      return step;
    });
    return { shown, cued, at: from + (readings.length - 1) * 200 };
  };
  const times = (n: number, one: Reading<Key>) => Array.from({ length: n }, () => one);
  const DOUBTED: Reading<Key> = { ...ALL, doubt: ["strength"] };

  it("says enough two readings after the last needed value came, once the scan is no glance", () => {
    const steps = over([...times(ENOUGH_AFTER_MS / 200, PART), ...times(4, ALL)]).shown;
    const first = ENOUGH_AFTER_MS / 200;
    expect(steps.slice(first, first + 4).map(({ shows }) => shows)).toEqual([null, null, "enough", "enough"]);
    // The buzz comes with the word, once.
    expect(steps.slice(first, first + 4).map(({ stops }) => stops)).toEqual([false, false, true, false]);
  });

  it("gone on with, says to turn, and to stop again only over something new or after a while", () => {
    const stopped = over(times(ENOUGH_AFTER_MS / 200 + 3, ALL));
    expect(stopped.shown.at(-1)!.shows).toBe("enough");
    const on = readOn(stopped.cued, ALL, stopped.at);
    const quiet = STOP_AGAIN_AFTER_MS / 200 - 1;
    // The same values: nothing new to stop for, until a while has gone.
    const same = over(times(quiet + 2, ALL), on, stopped.at + 200).shown.map(({ shows }) => shows);
    expect(same.slice(0, quiet)).toEqual(times(quiet, ALL).map(() => "turn"));
    expect(same.at(-1)).toBe("enough");
    // A needed value that changed, once it has stood its moment.
    const other = reading({ name: "Examplitol", strength: "40 mg" });
    expect(over(times(3, other), on, stopped.at + 200).shown.map(({ shows }) => shows)).toEqual([
      "turn",
      "turn",
      "enough",
    ]);
  });

  it("gone on with over a doubt, says to stop as soon as that doubt has gone", () => {
    const stopped = over(times(CHECK_AFTER_MS / 200 + 1, DOUBTED));
    expect(stopped.shown.at(-1)!.shows).toBe("check");
    const on = readOn(stopped.cued, DOUBTED, stopped.at);
    expect(over(times(2, DOUBTED), on, stopped.at + 200).shown.map(({ shows }) => shows)).toEqual([
      "turn",
      "turn",
    ]);
    expect(over([ALL], on, stopped.at + 200).shown[0]!.shows).toBe("enough");
  });

  // The user, 2026-12-25: "we don't seem to get much better data after 3 seconds, but it can take 2 or 3 times
  // that to show the \"we've read all we can".
  /** The first word to stop: which, and how long after the first read. `fresh`: new words come until then (ms). */
  const stopOf = (one: Reading<Key>, freshUntil = 0, then: Reading<Key> = one) => {
    let cued = NOT_CUED;
    for (let at = 0; at <= 20_000; at += 200) {
      const step = cueStep(FIELDS, at < freshUntil ? one : then, cued, at, at > 0 && at < freshUntil);
      cued = step.cued;
      if (step.shows && step.shows !== "turn") return { says: step.shows, at, buzz: step.stops };
    }
    return null;
  };

  it("stops from 3 s once nothing new came for a second, by what it has: a doubt to check, or a needed field missing", () => {
    expect(stopOf(DOUBTED)).toEqual({ says: "check", at: STOP_AFTER_MS, buzz: true });
    expect(stopOf(PART)).toEqual({ says: "missing", at: STOP_AFTER_MS, buzz: true });
  });

  it("goes on while words it hadn't seen still come or a value changes, and stops a second after the last", () => {
    expect(stopOf(PART, 5000)).toEqual({ says: "missing", at: 4800 + QUIET_MS, buzz: true });
    // A value that came late counts as new too.
    expect(stopOf(PART, 4000, DOUBTED)).toEqual({ says: "check", at: 4000 + QUIET_MS, buzz: true });
  });

  it("stops at 8 s whatever still comes", () => {
    expect(stopOf(PART, 20_000)).toEqual({ says: "missing", at: STOP_AT_MOST_MS, buzz: true });
  });

  it("gone on with after a stop with a field missing, counts from there", () => {
    const stopped = over(times(STOP_AFTER_MS / 200 + 1, PART));
    expect(stopped.shown.at(-1)!.shows).toBe("missing");
    const on = readOn(stopped.cued, PART, stopped.at);
    // The missing value comes: enough, once it has stood its moment, with no wait for another three seconds.
    expect(over(times(3, ALL), on, stopped.at + 200).shown.map(({ shows }) => shows)).toEqual([
      "turn",
      "turn",
      "enough",
    ]);
    // Nothing comes: it says so again only after a while.
    const same = over(times(STOP_AGAIN_AFTER_MS / 200 + 1, PART), on, stopped.at + 200).shown;
    expect(same.slice(0, -2).every(({ shows }) => shows === "turn")).toBe(true);
    expect(same.at(-1)!.shows).toBe("missing");
  });

  it("never stops a target that needs no field", () => {
    let cued = NOT_CUED;
    for (let at = 0; at <= 10_000; at += 200) {
      const step = cueStep(NONE_NEEDED, PART, cued, at);
      cued = step.cued;
      expect(step.shows).toBeNull();
    }
  });
});
