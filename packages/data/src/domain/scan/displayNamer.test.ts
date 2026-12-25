import { describe, expect, it } from "vitest";
import { VITALS, vitalDetailsZSchema } from "../../db/schema/timeline/vitals";
import {
  DISPLAY_FIELDS,
  DISPLAY_RANGES,
  DISPLAY_TEMPERATURES,
  type DisplayField,
  displayKind,
  displayReadings,
  nameAnswer,
  nameDisplay,
} from "./displayNamer";

// Every reading here is made up.

describe("one answer's numbers", () => {
  it("names a cuff's three numbers, a line each, in screen order", () => {
    expect(nameAnswer("cuff", "120\n80\n72").values).toEqual({ systolic: 120, diastolic: 80, heartRate: 72 });
    expect(nameAnswer("oximeter", "97\n64").values).toEqual({ spo2: 97, heartRate: 64 });
    // A space inside a number is closed.
    expect(nameAnswer("cuff", "12 0\n80\n72").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
  });

  it("lets a word printed beside a number name it before any order", () => {
    // Out of screen order, and a memory number and a clock among them.
    expect(nameAnswer("cuff", "72 PUL\n10:42\n120 SYS\nM 04\n80 DIA").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
    // One label only: the rest is named from the rows no label claimed.
    expect(nameAnswer("cuff", "120 SYS\n80\n72").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
    expect(nameAnswer("oximeter", "64 /min\n97 %").values).toEqual({ spo2: 97, heartRate: 64 });
    // The 2 of a written "SpO2" joins the row's digits, so that row names nothing: left to the person, as proven.
    expect(nameAnswer("oximeter", "97 %SpO2\n64 bpm").values).toEqual({ heartRate: 64 });
  });

  it("leaves out a clock, a date, a memory row and a row the photo cut off", () => {
    expect(nameAnswer("cuff", "10:42\n12/24\n120\n80\n72\nM 04").values).toEqual({
      systolic: 120,
      diastolic: 80,
      heartRate: 72,
    });
    expect(nameAnswer("cuff", "120\n80\ncut off").values).toEqual({ systolic: 120, diastolic: 80 });
    // A memory number with no mark, between the readings: the rows above it stand.
    expect(nameAnswer("cuff", "120\n80\n04\n72").values).toEqual({ systolic: 120, diastolic: 80 });
  });

  it("names nothing when the bottom pressure is not lower than the top", () => {
    expect(nameAnswer("cuff", "80 SYS\n120 DIA\n72").values).toEqual({});
    // By order, the naming stops at the bottom pressure.
    expect(nameAnswer("cuff", "120\n130\n72").values).toEqual({ systolic: 120 });
  });

  it("stops the naming at a number outside its range", () => {
    expect(nameAnswer("cuff", "12\n80\n72").values).toEqual({});
    expect(nameAnswer("cuff", "120\n80\n12").values).toEqual({ systolic: 120, diastolic: 80 });
    expect(nameAnswer("cuff", "120\n30\n72").values).toEqual({ systolic: 120 });
    expect(nameAnswer("oximeter", "64\n97").values).toEqual({});
    expect(nameAnswer("oximeter", "101\n64").values).toEqual({});
  });

  it("cuts a digit a line only when exactly one cut fits", () => {
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n7\n2")).toEqual({
      values: { systolic: 120, diastolic: 80, heartRate: 72 },
      several: [],
    });
    expect(nameAnswer("oximeter", "9\n7\n6\n4").values).toEqual({ spo2: 97, heartRate: 64 });
    // A stray digit after the pulse: the pressures stand, the pulse is the person's.
    expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n7\n2\n1").values).toEqual({ systolic: 120, diastolic: 80 });
    // A digit short: nothing stands.
    expect(nameAnswer("cuff", "1\n2\n8\n0\n7\n2").values).toEqual({});
  });

  it("drops a line holding a question mark, and the rows after it move up", () => {
    // Pinned as it is: the pulse moves up into the bottom pressure's place when it fits there.
    expect(nameAnswer("cuff", "120\n?\n72").values).toEqual({ systolic: 120, diastolic: 72 });
    expect(nameAnswer("oximeter", "?\n64").values).toEqual({});
    expect(nameAnswer("oximeter", "97\n?").values).toEqual({ spo2: 97 });
  });
});

describe("the three answers together", () => {
  const good = "120\n80\n72";
  const all: DisplayField[] = ["systolic", "diastolic", "heartRate"];

  it("gives a value only when every answer names it the same", () => {
    expect(nameDisplay("cuff", [good, good, good])).toEqual({
      values: { systolic: 120, diastolic: 80, heartRate: 72 },
      look: [],
    });
    expect(nameDisplay("cuff", [good, "120\n80\n73", good])).toEqual({
      values: { systolic: 120, diastolic: 80 },
      look: ["heartRate"],
    });
    expect(nameDisplay("oximeter", ["97\n64", "97\n64", "97\n64"])).toEqual({
      values: { spo2: 97, heartRate: 64 },
      look: [],
    });
  });

  it("leaves every field to look at when an ask failed or came back empty", () => {
    expect(nameDisplay("cuff", [good, null, good])).toEqual({ values: {}, look: all });
    expect(nameDisplay("cuff", [good, "", good])).toEqual({ values: {}, look: all });
    expect(nameDisplay("cuff", [good, good, "120\n80\ncut off"]).look).toEqual(["heartRate"]);
  });

  it("leaves every field to look at with no answers", () => {
    expect(nameDisplay("cuff", [])).toEqual({ values: {}, look: all });
    expect(nameDisplay("oximeter", [null, null, null])).toEqual({ values: {}, look: ["spo2", "heartRate"] });
  });
});

describe("the kind", () => {
  it("takes two answers that agree", () => {
    expect(displayKind(["cuff", "cuff"])).toBe("cuff");
    expect(displayKind([" Oximeter\n", "oximeter"])).toBe("oximeter");
    expect(displayKind(["cuff", "other", "cuff"])).toBe("cuff");
    expect(displayKind(["cuff", null, "cuff"])).toBe("cuff");
  });

  it("takes none when they differ, or name another thing", () => {
    expect(displayKind(["cuff", "oximeter"])).toBeNull();
    expect(displayKind(["cuff", "oximeter", "cuff"])).toBeNull();
    expect(displayKind(["cuff"])).toBeNull();
    expect(displayKind(["cuff", null])).toBeNull();
    expect(displayKind(["scale", "scale"])).toBeNull();
    expect(displayKind(["other", "other"])).toBeNull();
    expect(displayKind(["can't tell", "can't tell"])).toBeNull();
    expect(displayKind([])).toBeNull();
  });
});

describe("the readings to save", () => {
  const passes = (readings: unknown) => vitalDetailsZSchema.safeParse({ readings }).success;

  it("makes blood pressure and heart rate of a whole cuff", () => {
    const readings = displayReadings("cuff", { systolic: 120, diastolic: 80, heartRate: 72 });
    expect(readings).toEqual([
      { type: "bloodPressure", systolic: 120, diastolic: 80 },
      { type: "heartRate", value: 72 },
    ]);
    expect(passes(readings)).toBe(true);
  });

  it("makes blood pressure alone without a pulse, and nothing without a pressure", () => {
    const readings = displayReadings("cuff", { systolic: 120, diastolic: 80 });
    expect(readings).toEqual([{ type: "bloodPressure", systolic: 120, diastolic: 80 }]);
    expect(passes(readings)).toBe(true);
    expect(displayReadings("cuff", { systolic: 120, heartRate: 72 })).toEqual([]);
    expect(displayReadings("cuff", {})).toEqual([]);
  });

  it("makes oxygen and heart rate of an oximeter, and nothing without the oxygen", () => {
    const readings = displayReadings("oximeter", { spo2: 97, heartRate: 64 });
    expect(readings).toEqual([
      { type: "spo2", value: 97 },
      { type: "heartRate", value: 64 },
    ]);
    expect(passes(readings)).toBe(true);
    expect(passes(displayReadings("oximeter", { spo2: 97 }))).toBe(true);
    expect(displayReadings("oximeter", { heartRate: 64 })).toEqual([]);
  });
});

describe("a thermometer", () => {
  it("names a temperature with its point, and its unit by the range it lies in", () => {
    expect(nameAnswer("thermometer", "98.6")).toEqual({
      values: { temperature: 98.6 },
      several: [],
      unit: "F",
    });
    expect(nameAnswer("thermometer", "36.8")).toEqual({
      values: { temperature: 36.8 },
      several: [],
      unit: "C",
    });
    expect(nameAnswer("thermometer", "36,8 °C").unit).toBe("C");
    expect(nameAnswer("thermometer", "08:15\n101.4 °F\nM 12").values).toEqual({ temperature: 101.4 });
  });

  it("places a point the answer left out, and reads a digit a line as one number", () => {
    expect(nameAnswer("thermometer", "1022").values).toEqual({ temperature: 102.2 });
    expect(nameAnswer("thermometer", "368").values).toEqual({ temperature: 36.8 });
    expect(nameAnswer("thermometer", "9\n8\n.\n6").values).toEqual({ temperature: 98.6 });
    expect(nameAnswer("thermometer", "3\n7\n1").values).toEqual({ temperature: 37.1 });
  });

  it("gives a number with no digit after its point with a mark to look at: a digit may have dropped", () => {
    expect(nameAnswer("thermometer", "102")).toEqual({
      values: { temperature: 102 },
      several: [],
      unit: "F",
      unsure: ["temperature"],
    });
    // Every answer the same, and still marked.
    expect(nameDisplay("thermometer", ["37", "37", "37"])).toEqual({
      values: { temperature: 37 },
      look: ["temperature"],
      unit: "C",
    });
    // A point placed in the one place that fits is sure.
    expect(nameDisplay("thermometer", ["973", "973", "973"])).toEqual({
      values: { temperature: 97.3 },
      look: [],
      unit: "F",
    });
    // Two of three is no value, with a decimal or without.
    expect(nameDisplay("thermometer", ["98", "98", "99"])).toEqual({ values: {}, look: ["temperature"] });
  });

  it("leaves a number outside both ranges, or against the unit read beside it, to the person", () => {
    expect(nameAnswer("thermometer", "72.4").values).toEqual({});
    expect(nameAnswer("thermometer", "?").values).toEqual({});
    expect(nameAnswer("thermometer", "98.6 °C").values).toEqual({});
    expect(nameAnswer("thermometer", "36.8 °F").values).toEqual({});
  });

  it("offers it only when the three answers agree", () => {
    expect(nameDisplay("thermometer", ["98.6", "98.6 °F", "986"])).toEqual({
      values: { temperature: 98.6 },
      look: [],
      unit: "F",
    });
    expect(nameDisplay("thermometer", ["98.6", "98.8", "98.6"])).toEqual({
      values: {},
      look: ["temperature"],
    });
    expect(nameDisplay("thermometer", ["98.6", "98", "98.6"])).toEqual({ values: {}, look: ["temperature"] });
    expect(nameDisplay("thermometer", ["98.6", null, "98.6"])).toEqual({ values: {}, look: ["temperature"] });
  });

  it("is a kind two answers name, and saves its temperature in Celsius", () => {
    expect(displayKind(["thermometer", "thermometer"])).toBe("thermometer");
    expect(displayKind(["thermometer", "cuff", "thermometer"])).toBeNull();
    const passes = (readings: unknown) => vitalDetailsZSchema.safeParse({ readings }).success;
    expect(displayReadings("thermometer", { temperature: 36.8 }, "C")).toEqual([
      { type: "temperature", value: 36.8 },
    ]);
    const [warm] = displayReadings("thermometer", { temperature: 98.6 }, "F");
    expect(warm?.type === "temperature" && warm.value).toBeCloseTo(37, 5);
    expect(passes([warm])).toBe(true);
    expect(displayReadings("thermometer", {})).toEqual([]);
  });
});

it("keeps every naming range inside the form's hard limits", () => {
  const limits = {
    systolic: VITALS.bloodPressure.fields.find((field) => field.key === "systolic"),
    diastolic: VITALS.bloodPressure.fields.find((field) => field.key === "diastolic"),
    heartRate: VITALS.heartRate.fields[0],
    spo2: VITALS.spo2.fields[0],
  };
  for (const field of ["systolic", "diastolic", "heartRate", "spo2"] as const) {
    const [low, high] = DISPLAY_RANGES[field];
    const hard = limits[field];
    expect(hard).toBeDefined();
    expect(low).toBeGreaterThanOrEqual(hard!.min);
    expect(high).toBeLessThanOrEqual(hard!.max);
    expect(low).toBeLessThan(high);
  }
  // A temperature's limits are in Celsius.
  const warm = VITALS.temperature.fields[0]!;
  const celsius = { C: (value: number) => value, F: (value: number) => ((value - 32) * 5) / 9 };
  for (const unit of ["C", "F"] as const) {
    const [low, high] = DISPLAY_TEMPERATURES[unit];
    expect(celsius[unit](low)).toBeGreaterThanOrEqual(warm.min);
    expect(celsius[unit](high)).toBeLessThanOrEqual(warm.max);
  }
  expect(Object.keys(DISPLAY_FIELDS)).toEqual(["cuff", "oximeter", "thermometer"]);
});
