import type { QueuedDisplay } from "./displayQueue";

import { describe, expect, it } from "vitest";
import { checkReadings, checkRefusal, checkRow, shortOf, unitOf } from "./displayCheck";

// Every number here is made up.

const photo = { id: 1, picture: new Blob(["made-up"]), takenAt: 100 };
const read = (
  kind: "cuff" | "oximeter" | "thermometer" | "scale",
  named: Extract<QueuedDisplay, { state: "read" }>["named"],
): QueuedDisplay => ({ ...photo, state: "read", kind, named, answers: [] });

describe("a photo as the check's row", () => {
  it("says nothing of a photo still read, asks the device of one with none, and opens every box of one with no number", () => {
    expect(checkRow({ ...photo, state: "reading" }).reading).toEqual({ values: { kind: "" }, unsure: [] });
    expect(checkRow({ ...photo, state: "missed", why: "kind" }).reading.values).toEqual({ kind: "?" });
    expect(checkRow({ ...photo, state: "missed", why: "failed" }).reading.values).toEqual({ kind: "?" });
    expect(checkRow({ ...photo, state: "missed", why: "failed", kind: "cuff" }).reading).toEqual({
      values: { kind: "cuff" },
      unsure: ["systolic", "diastolic", "heartRate"],
    });
    // One the phone doesn't read opens the same way.
    expect(checkRow({ ...photo, state: "missed", why: "typed", kind: "cuff" }).reading).toEqual({
      values: { kind: "cuff" },
      unsure: ["systolic", "diastolic", "heartRate"],
    });
  });

  it("holds a read photo's numbers, the ones to look at in doubt, and a weight's missing unit", () => {
    expect(
      checkRow(read("cuff", { values: { systolic: 121, diastolic: 79 }, look: ["heartRate"] })).reading,
    ).toEqual({ values: { kind: "cuff", systolic: "121", diastolic: "79" }, unsure: ["heartRate"] });
    expect(checkRow(read("scale", { values: { weight: 151.5 }, look: [] })).reading).toEqual({
      values: { kind: "scale", weight: "151.5" },
      unsure: ["unit"],
    });
    expect(
      checkRow(read("thermometer", { values: { temperature: 98.1 }, look: ["temperature"], unit: "F" }))
        .reading.values,
    ).toEqual({ kind: "thermometer", unit: "F", temperature: "98.1" });
  });
});

describe("what a checked row saves", () => {
  it("makes a cuff's blood pressure with its heart rate, and none while a pressure is missing", () => {
    expect(checkReadings({ kind: "cuff", systolic: "121", diastolic: "79", heartRate: "66" })).toEqual([
      { type: "bloodPressure", systolic: 121, diastolic: 79 },
      { type: "heartRate", value: 66 },
    ]);
    expect(checkReadings({ kind: "cuff", systolic: "121", diastolic: "79", heartRate: "" })).toEqual([
      { type: "bloodPressure", systolic: 121, diastolic: 79 },
    ]);
    expect(checkReadings({ kind: "cuff", systolic: "121" })).toEqual([]);
    expect(checkReadings({ kind: "" })).toEqual([]);
    expect(checkReadings({ kind: "?" })).toEqual([]);
  });

  it("saves nothing the vitals form would refuse, nor a line that holds no number", () => {
    expect(checkReadings({ kind: "cuff", systolic: "79", diastolic: "121" })).toEqual([]);
    expect(checkReadings({ kind: "oximeter", spo2: "140" })).toEqual([]);
    expect(checkReadings({ kind: "oximeter", spo2: "97", heartRate: "x" })).toEqual([]);
  });

  it("stores a temperature in Celsius by its size and a weight only with its unit", () => {
    expect(unitOf({ kind: "thermometer", temperature: "98.6" })).toBe("F");
    expect(unitOf({ kind: "thermometer", temperature: "37,1" })).toBe("C");
    // A number typed over a misread one corrects its unit with it, whatever unit was read.
    expect(unitOf({ kind: "thermometer", temperature: "37.1", unit: "F" })).toBe("C");
    expect(
      checkRefusal("temperature", "37.1", { kind: "thermometer", temperature: "37.1", unit: "F" }),
    ).toBeNull();
    expect(unitOf({ kind: "thermometer", unit: "F" })).toBe("F");
    const [warm] = checkReadings({ kind: "thermometer", temperature: "98.6" });
    expect(warm).toMatchObject({ type: "temperature" });
    expect((warm as { value: number }).value).toBeCloseTo(37, 5);
    expect(checkReadings({ kind: "scale", weight: "150" })).toEqual([]);
    expect(checkReadings({ kind: "scale", weight: "70", unit: "kg" })).toEqual([
      { type: "weight", value: 70 },
    ]);
  });
});

describe("a typed number the row can't take", () => {
  it("is one outside the vitals form's hard limits, a part number where a whole one is asked, or no number", () => {
    expect(checkRefusal("spo2", "101", { kind: "oximeter", spo2: "101" })).toBe("range");
    expect(checkRefusal("spo2", "97.5", { kind: "oximeter", spo2: "97.5" })).toBe("range");
    expect(checkRefusal("spo2", "nine", { kind: "oximeter", spo2: "nine" })).toBe("range");
    expect(checkRefusal("spo2", "97", { kind: "oximeter", spo2: "97" })).toBeNull();
    // A pressure the namer's narrower range leaves out is still the person's to type.
    expect(checkRefusal("systolic", "260", { kind: "cuff", systolic: "260" })).toBeNull();
  });

  it("is a bottom pressure not under the top one, typed in either box", () => {
    expect(checkRefusal("diastolic", "130", { kind: "cuff", systolic: "121", diastolic: "130" })).toBe(
      "order",
    );
    expect(checkRefusal("systolic", "70", { kind: "cuff", systolic: "70", diastolic: "79" })).toBe("order");
    expect(checkRefusal("diastolic", "79", { kind: "cuff", systolic: "121", diastolic: "79" })).toBeNull();
  });

  it("judges a temperature and a weight in the row's own unit", () => {
    expect(checkRefusal("temperature", "98.6", { kind: "thermometer", temperature: "98.6" })).toBeNull();
    expect(checkRefusal("temperature", "55", { kind: "thermometer", temperature: "55" })).toBe("range");
    expect(checkRefusal("weight", "150.5", { kind: "scale", weight: "150.5" })).toBeNull();
    expect(checkRefusal("weight", "0", { kind: "scale", weight: "0", unit: "kg" })).toBe("range");
  });
});

describe("a photo's reading under its small picture", () => {
  it("is short, and nothing where a needed number is missing or the photo wasn't read", () => {
    expect(shortOf(read("cuff", { values: { systolic: 121, diastolic: 79, heartRate: 66 }, look: [] }))).toBe(
      "121/79",
    );
    expect(shortOf(read("oximeter", { values: { spo2: 97 }, look: [] }))).toBe("97%");
    expect(shortOf(read("cuff", { values: { systolic: 121 }, look: ["diastolic"] }))).toBeNull();
    expect(shortOf({ ...photo, state: "missed", why: "kind" })).toBeNull();
    expect(shortOf({ ...photo, state: "reading" })).toBeNull();
  });
});
