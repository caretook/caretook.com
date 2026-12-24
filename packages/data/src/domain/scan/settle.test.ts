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

  it("changes to a value three readings in a row have said, however long the first stood", () => {
    const first = Array.from({ length: 9 }, () => "TAKE 7 TABLET");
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

  it("changes to another value only once more readings have said it", () => {
    expect(reads("TAKE 7 TABLET", "TAKE 1 TABLET").values.directions).toBe("TAKE 7 TABLET");
    expect(reads("TAKE 7 TABLET", "TAKE 1 TABLET", "TAKE 1 TABLET").values.directions).toBe("TAKE 1 TABLET");
  });
});
