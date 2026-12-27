import type { Reading, ScanField } from "./target";

import { describe, expect, it } from "vitest";
import {
  cueFor,
  cueStep,
  FAR_AFTER_MS,
  hasEnough,
  needsTurn,
  NOT_CUED,
  QUIET_MS,
  readOn,
  STOP_AGAIN_AFTER_MS,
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

const WORDS_IN_VIEW = ["take", "one", "tablet", "daily"];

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

describe("a doubt of the last gate alone", () => {
  it("ends the scan when a sure reading would, and says to check, not that all is read", () => {
    const run = (one: Reading<Key>) => {
      let cued = NOT_CUED;
      return Array.from({ length: 30 }, (_, i) => {
        const step = cueStep(FIELDS, one, cued, i * 200, WORDS_IN_VIEW);
        cued = step.cued;
        return step;
      });
    };
    const [sure, asked] = [run(ALL), run({ ...ALL, doubt: ["strength"], late: ["strength"] })];
    expect(asked.map(({ ends, stops }) => [ends, stops])).toEqual(
      sure.map(({ ends, stops }) => [ends, stops]),
    );
    const end = sure.findIndex(({ ends }) => ends);
    expect([sure[end]?.shows, asked[end]?.shows]).toEqual(["enough", "check"]);
    // Any other doubt reads on.
    expect(run({ ...ALL, doubt: ["strength"] }).some(({ ends }) => ends)).toBe(false);
  });
});

describe("the cue", () => {
  it("says to turn only once a needed field has stayed empty a while after the first read", () => {
    expect(cueFor(FIELDS, reading({}), at(null))).toBeNull();
    expect(cueFor(FIELDS, PART, at(TURN_AFTER_MS - 1))).toBeNull();
    expect(cueFor(FIELDS, PART, at(TURN_AFTER_MS))).toBe("turn");
  });

  it("says to turn once a scan, and never over enough", () => {
    expect(cueFor(FIELDS, PART, at(TURN_AFTER_MS * 2, true))).toBeNull();
    expect(cueFor(FIELDS, ALL, at(TURN_AFTER_MS * 2))).toBeNull();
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
});

describe("a scan's cue over its readings", () => {
  /** The cue after each reading, one every 200 ms from `from`. */
  const WORDS = ["take", "one", "tablet", "daily", "with", "food"];
  const over = (readings: readonly Reading<Key>[], was = NOT_CUED, from = 0, inView = true) => {
    let cued = was;
    const shown = readings.map((one, i) => {
      const step = cueStep(FIELDS, one, cued, from + i * 200, inView ? WORDS : []);
      cued = step.cued;
      return step;
    });
    return { shown, cued, at: from + (readings.length - 1) * 200 };
  };
  const times = <One>(n: number, one: One) => Array.from({ length: n }, () => one);
  const DOUBTED: Reading<Key> = { ...ALL, doubt: ["strength"] };
  const QUIET = QUIET_MS / 200;
  const says = ({ shown }: ReturnType<typeof over>) => shown.map(({ shows }) => shows);

  // The user, 2026-12-26: "a little too quick to decide it is all green"; and before it, "don't keep searching once
  // nothing is changing".
  it("stops at once when all is read and sure, and only then", () => {
    // Sure is three readings in a row: enough at the third, and the buzz comes with the word, once.
    const whole = { ...ALL, values: { ...ALL.values, quantity: "30" } };
    const clean = over(times(5, whole));
    expect(says(clean)).toEqual([null, null, "enough", "enough", "enough"]);
    expect(clean.shown.map(({ stops }) => stops)).toEqual([false, false, true, false, false]);
    // Something it doesn't look for still empty may be coming into view: a quiet time after the last change.
    expect(says(over([...times(4, ALL), ...times(3, whole)]))).toEqual([...times(6, null), "enough"]);
    expect(says(over(times(QUIET + 1, ALL)))).toEqual([...times(QUIET, null), "enough"]);
    // A doubt left: to check, a quiet time after the last change.
    expect(says(over(times(QUIET + 1, DOUBTED))).at(-1)).toBe("check");
    // One still gaining goes on, however long: a new value each reading never stops.
    const gaining = Array.from({ length: 100 }, (_, i) =>
      reading({ name: "Examplitol", strength: `${i} mg` }),
    );
    expect(says(over(gaining)).filter((cue) => cue && cue !== "turn")).toEqual([]);
  });

  it("counts as changed a new field, a value not shown before and a doubt settled, never a value going back and forth", () => {
    const quietBut = (last: Reading<Key>, before: Reading<Key> = DOUBTED) =>
      says(over([...times(QUIET, before), last])).at(-1);
    expect(quietBut(DOUBTED)).toBe("check");
    // A field that isn't needed came: it goes on.
    expect(quietBut({ ...DOUBTED, values: { ...DOUBTED.values, quantity: "30" } })).toBeNull();
    // A value it hadn't shown.
    expect(quietBut({ ...DOUBTED, values: { ...DOUBTED.values, strength: "40 mg" } })).toBeNull();
    // The doubt settled: it goes on, and says enough a quiet time later.
    expect(quietBut(ALL)).toBeNull();
    expect(says(over([...times(QUIET, DOUBTED), ...times(QUIET + 1, ALL)])).at(-1)).toBe("enough");
    // Two readings of one field, turn about: neither is ever sure, so it is never enough.
    const other = reading({ name: "Examplitol", strength: "40 mg" });
    const flips = Array.from({ length: QUIET + 3 }, (_, i) => (i % 2 ? other : ALL));
    expect(says(over(flips))).not.toContain("enough");
    // The doubt coming back and going again is no change either.
    const wavers = Array.from({ length: QUIET + 3 }, (_, i) => (i % 2 ? DOUBTED : ALL));
    expect(says(over(wavers)).at(-1)).not.toBeNull();
  });

  it("buzzes once for a doubt, however often a new value brings the word back", () => {
    const gains = ["30", "60", "90"].flatMap((quantity) =>
      times(QUIET + 2, { ...DOUBTED, values: { ...DOUBTED.values, quantity } }),
    );
    const { shown } = over(gains);
    expect(shown.filter(({ shows }, i) => shows === "check" && shown[i - 1]?.shows !== "check")).toHaveLength(
      3,
    );
    expect(shown.filter(({ stops }) => stops)).toHaveLength(1);
  });

  it("with a needed field still empty says so after the quiet time, over words in view only, and buzzes once", () => {
    const quiet = over(times(QUIET + 1, PART));
    expect(quiet.shown.at(-1)).toMatchObject({ shows: "missing", stops: true });
    // A picture blurred or moving shows no words: it hasn't looked yet, however long that lasts.
    const blurred = over(times(QUIET * 5, PART), NOT_CUED, 0, false);
    expect(says(blurred).filter((cue) => cue === "missing")).toEqual([]);
    // It says to hold it farther away once that has lasted, with no buzz, and only until words come back.
    expect(says(blurred).indexOf("far")).toBe(FAR_AFTER_MS / 200 + 1);
    expect(blurred.shown.some(({ stops }) => stops)).toBe(false);
    // Words in view again: the quiet counts from there.
    const back = over(times(QUIET + 1, PART), blurred.cued, blurred.at + 200);
    expect(says(back).indexOf("missing")).toBe(QUIET - 1);
    expect(says(back)).not.toContain("far");
    // Something new came: it reads on by itself, says to turn, and says missing again without a second buzz.
    const more = reading({ name: "Examplitol", quantity: "60" });
    const again = over(times(QUIET + 1, more), quiet.cued, quiet.at + 200);
    expect(says(again)).toEqual([...times(QUIET, "turn"), "missing"]);
    expect(again.shown.some(({ stops }) => stops)).toBe(false);
    // The missing value comes: enough a quiet time later, with its own buzz.
    const whole = over(times(QUIET + 1, ALL), quiet.cued, quiet.at + 200);
    expect(whole.shown.at(-1)).toMatchObject({ shows: "enough", stops: true });
  });

  it("all read, a view gone empty stops it all the same", () => {
    expect(says(over(times(QUIET + 1, ALL), NOT_CUED, 0, false)).at(-1)).toBe("enough");
  });

  it("gone on with, says to turn, and to stop again only over something new or after a while", () => {
    const stopped = over(times(QUIET + 1, ALL));
    expect(stopped.shown.at(-1)!.shows).toBe("enough");
    const on = readOn(stopped.cued, ALL, stopped.at);
    const quiet = STOP_AGAIN_AFTER_MS / 200 - 1;
    const same = over(times(quiet + 2, ALL), on, stopped.at + 200).shown;
    expect(same.slice(0, quiet).every(({ shows }) => shows === "turn")).toBe(true);
    expect(same.at(-1)!.shows).toBe("enough");
    // A needed value that changed, a quiet time after it came.
    const other = reading({ name: "Examplitol", strength: "40 mg" });
    expect(says(over(times(QUIET + 1, other), on, stopped.at + 200))).toEqual([
      ...times(QUIET, "turn"),
      "enough",
    ]);
  });

  it("gone on with over a doubt, says to stop once that doubt has gone", () => {
    const stopped = over(times(QUIET + 1, DOUBTED));
    expect(stopped.shown.at(-1)!.shows).toBe("check");
    const on = readOn(stopped.cued, DOUBTED, stopped.at);
    expect(says(over(times(2, DOUBTED), on, stopped.at + 200))).toEqual(["turn", "turn"]);
    expect(says(over(times(QUIET + 1, ALL), on, stopped.at + 200)).at(-1)).toBe("enough");
  });

  describe("with what the form needs read and something most labels show still empty", () => {
    const LABEL: readonly ScanField<Key>[] = FIELDS.map((field) =>
      field.key === "quantity" ? { ...field, wanted: true as const } : field,
    );
    const FRONT = ["take", "one", "tablet", "daily", "with", "food"];
    const SIDE = ["maple", "example", "pharmacy", "street", "town", "phone"];
    const BACK = ["discard", "after", "keep", "away", "from", "children"];
    /** The cue as each view stands for `readings` readings. */
    const turned = (views: readonly (readonly string[])[], readings = 10, one = ALL) => {
      let cued = NOT_CUED;
      return views
        .flatMap((view) => times(readings, view))
        .map((view, i) => {
          const step = cueStep(LABEL, one, cued, i * 200, view);
          cued = step.cued;
          return step;
        });
    };

    it("names it at once and never stops by itself, however long the thing is held still", () => {
      const still = turned([FRONT], 300);
      const words = still.map(({ shows }) => shows);
      expect(new Set(words)).toEqual(new Set(["missing", "either"]));
      // Nothing new for three seconds: Done is said to be fine too, and stays said.
      expect(words.indexOf("either")).toBe(3000 / 200);
      expect(words.lastIndexOf("missing")).toBe(3000 / 200 - 1);
      expect(still[0]!.lacks).toEqual(["quantity"]);
      // A buzz would say to stop turning.
      expect(still.some(({ stops }) => stops)).toBe(false);
      expect(hasEnough(LABEL, ALL)).toBe(false);
    });

    it("asks for no turn where the thing says it has none", () => {
      const box = turned([FRONT], 10, { ...ALL, absent: ["quantity"] });
      expect(box.map(({ shows }) => shows)).not.toContain("missing");
      expect(box.at(-1)!.shows).toBe("enough");
    });

    it("says Done is ready once it was turned round and nothing more came, and reads on", () => {
      // One other side is no turn round.
      expect(turned([FRONT, SIDE]).map(({ shows }) => shows)).not.toContain("ready");
      expect(turned([FRONT, SIDE, BACK]).at(-1)!.shows).toBe("ready");
      expect(turned([FRONT, SIDE, FRONT]).at(-1)!.shows).toBe("ready");
      expect(turned([FRONT, SIDE, BACK]).filter(({ stops }) => stops)).toHaveLength(1);
      // A blur's words come and go: they are no side.
      const blur = Array.from({ length: 30 }, (_, i) => FRONT.map((word) => `${word}${i}`));
      expect(turned([FRONT, ...blur], 1).map(({ shows }) => shows)).not.toContain("ready");
    });

    it("is enough as soon as it comes, after Done was ready too", () => {
      const whole = { ...ALL, values: { ...ALL.values, quantity: "30" } };
      const { cued } = turned([FRONT, SIDE, BACK]).at(-1)!;
      let now = cued;
      const after = times(3, whole).map((one, i) => {
        const step = cueStep(LABEL, one, now, 10_000 + i * 200, BACK);
        now = step.cued;
        return step.shows;
      });
      expect(after.at(-1)).toBe("enough");
    });
  });

  it("never stops a target that needs no field", () => {
    let cued = NOT_CUED;
    for (let at = 0; at <= 10_000; at += 200) {
      const step = cueStep(NONE_NEEDED, PART, cued, at, WORDS_IN_VIEW);
      cued = step.cued;
      expect(step.shows).toBeNull();
    }
  });
});
