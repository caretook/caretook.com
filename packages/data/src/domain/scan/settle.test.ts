import type { Filled, Settled } from "./settle";

import { describe, expect, it } from "vitest";
import { fill, filledReading, finalReading, settle, settledReading } from "./settle";

/** The state after each reading, 300 ms apart; null is a reading that saw two values. */
const after = (...rx: (string | null | undefined)[]) => {
  let state: Settled<"rx"> = {};
  rx.forEach((value, i) => {
    state = settle(
      state,
      { values: value ? { rx: value } : {}, unsure: value === null ? ["rx"] : [] },
      i * 300,
    );
  });
  return settledReading(state);
};

describe("settle", () => {
  it("ticks after three like readings in a row, not two", () => {
    expect(after("123", "123").values).toEqual({});
    expect(after("123", "123", undefined, "123").values).toEqual({});
    expect(after("10MG", "10 mg", "10 mg").values).toEqual({ rx: "10MG" });
  });

  it("never takes one number or unit for a part of another", () => {
    const thrice = (value: string) => [value, value, value];
    for (const [first, then] of [
      ["2 mg", "2.5 mg"],
      ["5 mg", "2.5 mg"],
      ["5 mg", ".5 mg"],
      ["5 mg", "2 5 mg"],
      ["5 mg", "5-325 mg"],
      ["75 g", "75 mg"],
      ["75 mg", "75 mcg"],
      ["TAKE 1 TABLET", "TAKE 1.5 TABLETS"],
      ["TAKE 1 TABLET", "TAKE 1 1/2 TABLETS"],
      ["TAKE 2 TABLETS", "TAKE 1/2 TABLETS"],
    ] as const)
      expect([then, after(...thrice(first), ...thrice(then))]).toEqual([
        then,
        { values: {}, unsure: ["rx"] },
      ]);
    expect(after(...thrice("2.5 mg"), ...thrice("25 mg"))).toEqual({ values: {}, unsure: ["rx"] });
  });

  it("doesn't tick on three readings in an instant", () => {
    let state: Settled<"rx"> = {};
    for (const at of [0, 10, 20]) state = settle(state, { values: { rx: "1" }, unsure: [] }, at);
    expect(settledReading(state).values).toEqual({});
  });

  it("keeps a tick through a flicker or a gap", () => {
    expect(after("123", "123", "123", "128", undefined).values).toEqual({ rx: "123" });
  });

  it("empties a field two steady values were seen for, for good", () => {
    const one = ["111", "111", "111"];
    expect(after(...one, "222", "222", "222", ...one)).toEqual({ values: {}, unsure: ["rx"] });
    expect(after(...one, null, null, null)).toEqual({ values: {}, unsure: ["rx"] });
  });

  it("lets a line read whole take a part's place, but no number grow", () => {
    const part = ["TAKE 1 TABLET", "TAKE 1 TABLET", "TAKE 1 TABLET"];
    const whole = part.map((text) => `${text} DAILY`);
    expect(after(...part, ...whole).values).toEqual({ rx: whole[0] });
    expect(after(...whole, ...part).values).toEqual({ rx: whole[0] });
    expect(after("3", "3", "3", "30", "30", "30").unsure).toEqual(["rx"]);
  });

  it("ends unsure of what was read but never ticked, so nothing else fills it", () => {
    let state: Settled<"rx" | "qty"> = {};
    for (const [i, rx] of ["111", "222"].entries())
      state = settle(state, { values: { rx }, unsure: [] }, i * 300);
    expect(settledReading(state)).toEqual({ values: {}, unsure: [] });
    expect(finalReading(state)).toEqual({ values: {}, unsure: ["rx"] });
  });

  it("grows as a bottle turns: words in the middle, a cut word whole, but never a number", () => {
    const thrice = (value: string) => [value, value, value];
    const whole = "TAKE 1 TABLET BY MOUTH ONCE DAILY";
    expect(after(...thrice("TAKE 1 TAB ONCE DAILY"), ...thrice(whole)).values).toEqual({ rx: whole });
    expect(after(...thrice("TAKE 1 TABLET"), ...thrice("TAKE 10 TABLETS")).unsure).toEqual(["rx"]);
  });

  it("ends without a ticked value the last reading no longer says", () => {
    let state: Settled<"rx"> = {};
    for (let i = 0; i < 4; i++) state = settle(state, { values: { rx: "TAKE 1" }, unsure: [] }, i * 300);
    expect(finalReading(state)).toEqual({ values: { rx: "TAKE 1" }, unsure: [] });
    for (const reading of [
      { values: {}, unsure: [] },
      { values: {}, unsure: ["rx" as const] },
      { values: { rx: "TAKE 2" }, unsure: [] },
      { values: { rx: "TAKE 1 DAILY" }, unsure: [] },
    ])
      expect(finalReading(settle(state, reading, 1200))).toEqual({ values: {}, unsure: ["rx"] });
  });
});

describe("fill", () => {
  const reads = (...values: (string | undefined)[]) => {
    let state: Filled<"directions"> = {};
    for (const value of values)
      state = fill(
        state,
        value === undefined
          ? { values: {}, unsure: ["directions"] }
          : { values: { directions: value }, unsure: [] },
      );
    return filledReading(state);
  };

  it("fills at the first reading, and names nothing unsure", () => {
    expect(reads("TAKE 1 TABLET")).toEqual({ values: { directions: "TAKE 1 TABLET" }, unsure: [] });
  });

  it("is never emptied: a reading that is unsure, or lacks the field, leaves what it showed", () => {
    expect(reads("TAKE 1 TABLET DAILY", undefined, undefined).values.directions).toBe("TAKE 1 TABLET DAILY");
  });

  it("grows to a reading that says the same and more, and never shrinks back to a part of it", () => {
    expect(reads("TAKE 1 TABLET", "TAKE 1 TABLET BY MOUTH DAILY").values.directions).toBe(
      "TAKE 1 TABLET BY MOUTH DAILY",
    );
    expect(
      reads("TAKE 1 TABLET BY MOUTH DAILY", "TAKE 1 TABLET", "TAKE 1 TABLET", "TAKE 1 TABLET").values
        .directions,
    ).toBe("TAKE 1 TABLET BY MOUTH DAILY");
  });

  it("takes a number that the one standing begins, at once, and never goes back to its cut", () => {
    const counts = (...values: string[]) =>
      filledReading(
        values.reduce<Filled<"quantity">>(
          (state, value) => fill(state, { values: { quantity: value }, unsure: [] }),
          {},
        ),
      );
    // The edge of view cut "45" for as long as the sweep took to reach it.
    expect(counts("4", "4", "4", "4", "4", "45")).toEqual({ values: { quantity: "45" }, unsure: [] });
    expect(counts("45", "4", "4", "4", "4").values.quantity).toBe("45");
    // Another number is another value, by the rule for any.
    expect(counts("45", "45", "60").values.quantity).toBe("45");
  });

  it("changes to a value three readings in a row have said, while the first never stood three in a row", () => {
    const first = ["TAKE 7 TABLET", "TAKE 7 TABLET", "TAKE 9 TABLET", "TAKE 7 TABLET", "TAKE 7 TABLET"];
    expect(reads(...first, "TAKE 1 TABLET", "TAKE 1 TABLET").values.directions).toBe("TAKE 7 TABLET");
    expect(reads(...first, "TAKE 1 TABLET", "TAKE 1 TABLET", "TAKE 1 TABLET").values.directions).toBe(
      "TAKE 1 TABLET",
    );
    expect(
      reads(...first, "TAKE 1 TABLET", "TAKE 7 TABLET", "TAKE 1 TABLET", "TAKE 7 TABLET").values.directions,
    ).toBe("TAKE 7 TABLET");
  });

  it("keeps a doubt with the value it was said of, and drops it when a sure reading says it or more", () => {
    const said = (value: string, doubt = false) => ({
      values: { directions: value },
      unsure: [],
      ...(doubt && { doubt: ["directions" as const], cut: ["directions" as const] }),
    });
    const after = (...readings: ReturnType<typeof said>[]) =>
      filledReading(readings.reduce<Filled<"directions">>((state, reading) => fill(state, reading), {}));
    expect(after(said("TAKE 1 TABLET TWO TIMES A", true)).doubt).toEqual(["directions"]);
    expect(after(said("TAKE 1 TABLET TWO TIMES A", true)).cut).toEqual(["directions"]);
    expect(
      after(said("TAKE 1 TABLET TWO TIMES A", true), said("TAKE 1 TABLET TWO TIMES A DAY")).doubt,
    ).toBeUndefined();
    // A shorter reading in doubt says nothing of the whole one that stands.
    expect(after(said("TAKE 1 TABLET DAILY"), said("TAKE 1", true))).toEqual({
      values: { directions: "TAKE 1 TABLET DAILY" },
      unsure: [],
    });
  });

  describe("a value another one rivals", () => {
    const counts = (...values: string[]) =>
      filledReading(
        values.reduce<Filled<"quantity">>(
          (state, value) => fill(state, { values: { quantity: value }, unsure: [] }),
          {},
        ),
      );

    it("is in doubt, and no turn is asked for, once as many readings said another value as said it", () => {
      const torn = counts("30", "60", "30", "60", "30", "60");
      expect(torn.values.quantity).toBe("30");
      expect(torn.doubt).toEqual(["quantity"]);
      expect(torn.cut).toBeUndefined();
      // A misreading or two among many says nothing.
      expect(counts("30", "60", "30", "60", "30", "30", "30").doubt).toBeUndefined();
    });

    it("is cleared by holding on: the standing value's readings outgrow the other's", () => {
      expect(counts("30", "60", "30", "60", "30", "60", "30").doubt).toBeUndefined();
    });

    it("is not a part that grew into it, however long the part was read", () => {
      const grown = reads(
        ...Array.from({ length: 6 }, () => "TAKE 1 TABLET"),
        "TAKE 1 TABLET BY MOUTH DAILY",
      );
      expect(grown).toEqual({ values: { directions: "TAKE 1 TABLET BY MOUTH DAILY" }, unsure: [] });
      expect(counts("4", "4", "4", "4", "45").doubt).toBeUndefined();
    });
  });

  describe("a value read off the edge of view", () => {
    const said = (value: string, edge = false) => ({
      values: { rxNumber: value },
      unsure: [],
      // As a target says it: in doubt, of a cut row, and the edge's alone.
      ...(edge && { doubt: ["rxNumber" as const], cut: ["rxNumber" as const], edge: ["rxNumber" as const] }),
    });
    const after = (...readings: ReturnType<typeof said>[]) =>
      filledReading(readings.reduce<Filled<"rxNumber">>((state, reading) => fill(state, reading), {}));

    it("is in doubt and asks for a turn, until a reading says it away from the edge", () => {
      expect(after(said("1234567", true))).toMatchObject({ doubt: ["rxNumber"], cut: ["rxNumber"] });
      expect(after(said("1234567", true), said("1234567")).doubt).toBeUndefined();
    });

    it("still asks for a turn when it is also one of two values read clean", () => {
      // The other stood clean first, and as many readings have said it: a rival, whose own doubt no turn cures.
      const rivals = (edge: boolean) =>
        filledReading(
          [
            ...Array.from({ length: 3 }, () => said("7654321")),
            ...Array.from({ length: 3 }, () => said("1234567", edge)),
          ].reduce<Filled<"rxNumber">>((state, reading) => fill(state, reading, ["rxNumber"]), {}),
        );
      expect(rivals(false)).toEqual({ values: { rxNumber: "1234567" }, unsure: [], doubt: ["rxNumber"] });
      expect(rivals(true)).toMatchObject({ doubt: ["rxNumber"], cut: ["rxNumber"] });
    });

    it("stands clean for the weighing: three such readings make it sure, and a worse look takes neither that nor the mark", () => {
      const worse = { values: { rxNumber: "1234567" }, unsure: [], doubt: ["rxNumber" as const] };
      const state = [said("1234567", true), said("1234567", true), said("1234567", true), worse].reduce<
        Filled<"rxNumber">
      >((filled, reading) => fill(filled, reading), {});
      expect(state.rxNumber).toMatchObject({ sure: true, edge: true });
      expect(filledReading(state)).toMatchObject({ doubt: ["rxNumber"], cut: ["rxNumber"] });
    });
  });

  describe("a value that stood clean", () => {
    const said = (value: string, doubt = false) => ({
      values: { directions: value },
      unsure: [],
      ...(doubt && { doubt: ["directions" as const], cut: ["directions" as const] }),
    });
    const after = (...readings: ReturnType<typeof said>[]) =>
      filledReading(readings.reduce<Filled<"directions">>((state, reading) => fill(state, reading), {}));
    const times = (n: number, value: string, doubt = false) =>
      Array.from({ length: n }, () => said(value, doubt));
    const CLEAN = { values: { directions: "TAKE 1 TABLET DAILY" }, unsure: [] };

    // Scanning on after all was green put a "?" on values that were right (B-3624).
    it("keeps that when a later, worse look says it again in doubt", () => {
      expect(after(...times(3, "TAKE 1 TABLET DAILY"), ...times(4, "TAKE 1 TABLET DAILY", true))).toEqual(
        CLEAN,
      );
      // Two clean readings are not yet a value that stood: the doubt is the last reading's, as before.
      expect(after(...times(2, "TAKE 1 TABLET DAILY"), said("TAKE 1 TABLET DAILY", true)).doubt).toEqual([
        "directions",
      ]);
    });

    it("isn't replaced by doubted readings of another value, however many", () => {
      const stood = times(4, "TAKE 1 TABLET DAILY");
      expect(after(...stood, ...times(9, "TAKE 7 TABLET DAILY", true))).toEqual(CLEAN);
    });

    // Looking longer is what finds the refills on a bottle's other side: it may cost no value in hand (B-4040).
    it("is locked: never in doubt again, and changed only by a value read clean more often", () => {
      const first = times(10, "TAKE 1 TABLET DAILY");
      const other = (n: number) => times(n, "TAKE 7 TABLET DAILY");
      expect(after(...first, ...other(10))).toEqual(CLEAN);
      expect(after(...first, ...other(11))).toEqual({
        values: { directions: "TAKE 7 TABLET DAILY" },
        unsure: [],
      });
    });

    it("never gives way to a guess, however often it is said, though it stood for one reading only", () => {
      const guess = { ...said("SOME GARBLED DRUG ROW", true), guessed: ["directions" as const] };
      const filled = [said("TAKE 1 TABLET DAILY"), ...Array.from({ length: 9 }, () => guess)];
      expect(after(...filled).values.directions).toBe("TAKE 1 TABLET DAILY");
      // With nothing standing, the guess fills, in doubt.
      expect(after(guess)).toMatchObject({
        values: { directions: "SOME GARBLED DRUG ROW" },
        doubt: ["directions"],
      });
    });

    it("gives way at once, locked too, to one the label says over it, and never takes the place back", () => {
      const plain = times(10, "5");
      const left = { ...said("2"), beats: ["directions" as const] };
      expect(after(...plain, left).values.directions).toBe("2");
      expect(after(...plain, left, left, left, ...times(20, "5"))).toEqual({
        values: { directions: "2" },
        unsure: [],
      });
      // Read once, and the other after it: asked about.
      expect(after(left, ...times(20, "5"))).toEqual({
        values: { directions: "2" },
        unsure: [],
        doubt: ["directions"],
      });
    });

    // The hard case: a second bottle coming into view must not pass as the first.
    it("gives way, where it marks the record, to another read clean three times, with a doubt until more say it", () => {
      const after = (...readings: ReturnType<typeof said>[]) =>
        filledReading(
          readings.reduce<Filled<"directions">>((state, one) => fill(state, one, ["directions"]), {}),
        );
      const first = times(10, "TAKE 1 TABLET DAILY");
      const second = (n: number) => times(n, "TAKE 2 CAPSULES AT BEDTIME");
      expect(after(...first, ...second(2))).toEqual(CLEAN);
      expect(after(...first, ...second(3))).toEqual({
        values: { directions: "TAKE 2 CAPSULES AT BEDTIME" },
        unsure: [],
        doubt: ["directions"],
      });
      expect(after(...first, ...second(10)).doubt).toEqual(["directions"]);
      expect(after(...first, ...second(11)).doubt).toBeUndefined();
    });

    // A real bottle's prescriber, read clean for seven seconds: a worse look read as more of it, and put a "?" on it.
    it("isn't grown by a doubted reading, and loses the doubt of a rival once it is back", () => {
      expect(after(...times(3, "TAKE 1 TABLET"), said("TAKE 1 TABLET BY MOUTH DAILY", true))).toEqual({
        values: { directions: "TAKE 1 TABLET" },
        unsure: [],
      });
      const first = times(10, "TAKE 1 TABLET DAILY");
      expect(after(...first, ...times(3, "TAKE 2 CAPSULES AT BEDTIME"), said("TAKE 1 TABLET DAILY"))).toEqual(
        CLEAN,
      );
    });

    it("still grows to a reading that says the same and more, as that reading has it", () => {
      expect(after(...times(3, "TAKE 1 TABLET"), said("TAKE 1 TABLET BY MOUTH DAILY"))).toEqual({
        values: { directions: "TAKE 1 TABLET BY MOUTH DAILY" },
        unsure: [],
      });
    });
  });

  it("changes to another value only once more readings have said it", () => {
    expect(reads("TAKE 7 TABLET", "TAKE 1 TABLET").values.directions).toBe("TAKE 7 TABLET");
    expect(reads("TAKE 7 TABLET", "TAKE 1 TABLET", "TAKE 1 TABLET").values.directions).toBe("TAKE 1 TABLET");
  });
});
