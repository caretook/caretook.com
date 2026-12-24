import { expect, test } from "vitest";
import { nameAnswer, namePhoto, reportNamed, rowsOf, scoreNamed } from "./displayNamer.mjs";

// Every reading here is made up.

test("a row is its digits and what stands beside it", () => {
  expect(rowsOf("120 SYS\n80 DIA\n72 PUL\nM 04\n10:42\ncut off\nmmHg")).toEqual([
    { digits: "120", text: "120", label: "sys" },
    { digits: "80", text: "80", label: "dia" },
    { digits: "72", text: "72", label: "pulse" },
    { digits: "04", text: "04", label: "memory" },
    { digits: "1042", text: "1042", label: "time" },
    { digits: "", text: "", label: "cutoff" },
  ]);
  expect(rowsOf("36.8 °C")[0]).toEqual({ digits: "368", text: "36.8", label: "C" });
  expect(rowsOf("97 %SpO2\n64 /min").map((row) => row.label)).toEqual(["spo2", "pulse"]);
  expect(rowsOf("104 mg/dL")[0].label).toBe("mg/dL");
  expect(rowsOf("12 0")[0]).toEqual({ digits: "120", text: "120", label: null });
  expect(rowsOf(null)).toEqual([]);
});

test("a printed label names its number before any fit", () => {
  // Out of screen order, and a memory number and a time among them.
  expect(nameAnswer("cuff", "72 PUL\n10:42\n120 SYS\nM 04\n80 DIA").values).toEqual({
    sys: 120,
    dia: 80,
    pulse: 72,
  });
  // One label only: the rest is fitted from the rows no label claimed.
  expect(nameAnswer("cuff", "120 SYS\n80\n72").values).toEqual({ sys: 120, dia: 80, pulse: 72 });
  expect(nameAnswer("oximeter", "64 /min\n97 %").values).toEqual({ spo2: 97, pulse: 64 });
  expect(nameAnswer("thermometer", "98.6 °F")).toEqual({ values: { temp: 98.6 }, several: [], unit: "F" });
  expect(nameAnswer("scale", "70.5 kg")).toEqual({ values: { weight: 70.5 }, several: [], unit: "kg" });
  expect(nameAnswer("glucose", "08:15\n104 mg/dL\nM 12")).toEqual({
    values: { glucose: 104 },
    several: [],
    unit: "mg/dL",
  });
});

test("with no label the kind's shape fits, and what stands is kept", () => {
  expect(nameAnswer("cuff", "120\n80\n72").values).toEqual({ sys: 120, dia: 80, pulse: 72 });
  expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n7\n2").values).toEqual({ sys: 120, dia: 80, pulse: 72 });
  // A stray digit after the pulse, or the pulse cut off: the upper and lower stand, the pulse is the person's.
  expect(nameAnswer("cuff", "1\n2\n0\n8\n0\n7\n2\n1").values).toEqual({ sys: 120, dia: 80 });
  expect(nameAnswer("cuff", "120\n80\ncut off").values).toEqual({ sys: 120, dia: 80 });
  // A digit short: nothing stands.
  expect(nameAnswer("cuff", "12\n80\n72").values).toEqual({});
  expect(nameAnswer("cuff", "1\n2\n8\n0\n7\n2").values).toEqual({});
  // The memory number unmarked between the readings: the rows above it stand.
  expect(nameAnswer("cuff", "120\n80\n04\n72").values).toEqual({ sys: 120, dia: 80 });
  // The upper under the lower is no cuff's reading.
  expect(nameAnswer("cuff", "80 SYS\n120 DIA\n72").values).toEqual({});
  // A scale's point: as written, on a line of its own too; without it the person places it.
  expect(nameAnswer("scale", "1\n0\n4\n.\n2").values).toEqual({ weight: 104.2 });
  expect(nameAnswer("scale", "1042")).toEqual({ values: {}, several: ["weight"] });
  expect(nameAnswer("glucose", "12").values).toEqual({});
  // A decimal comma is a point; a comma between numbers is not.
  expect(nameAnswer("glucose", "5,6 mmol/L")).toEqual({
    values: { glucose: 5.6 },
    several: [],
    unit: "mmol/L",
  });
  expect(nameAnswer("scale", "70,5 kg").values).toEqual({ weight: 70.5 });
  // Named by order alone, and said so: a screen with its pulse in the middle would be named wrong here.
  expect(nameAnswer("cuff", "120\n72\n80").byOrder).toEqual(["sys", "dia", "pulse"]);
  expect(nameAnswer("cuff", "120 SYS\n80\n72").byOrder).toEqual(["dia", "pulse"]);
  expect(nameAnswer("clock", "10").values).toEqual({});
});

test("a number that differs between the asks is doubted, never guessed", () => {
  const good = "120 SYS\n80 DIA\n72 PUL";
  expect(namePhoto("cuff", [good, good, good]).values).toEqual({
    sys: { value: 120 },
    dia: { value: 80 },
    pulse: { value: 72 },
  });
  expect(namePhoto("cuff", [good, "120 SYS\n80 DIA\n73 PUL", good]).values.pulse).toEqual({ doubt: true });
  expect(namePhoto("cuff", [good, "120 SYS\n80 DIA\ncut off", good]).values.pulse).toEqual({ doubt: true });
  expect(namePhoto("cuff", [good, null, good]).values.sys).toEqual({ doubt: true });
  expect(namePhoto("scale", ["1042", "1042"]).values.weight).toEqual({ several: true });
  expect(namePhoto("thermometer", ["36.8", "36.8"])).toEqual({
    values: { temp: { value: 36.8 } },
    unit: "C",
  });
  expect(namePhoto("cuff", []).values.sys).toEqual({ empty: true });
});

test("the counts tell a partly read photo from a wrong one", () => {
  const photo = (id, device, ...texts) => ({
    id,
    group: `${device} real`,
    model: { rowRuns: texts.map((text) => ({ text })) },
  });
  const cuff = { numbers: ["120", "80", "72"] };
  const good = "120 SYS\n80 DIA\n72 PUL";
  const partly = "120\n80\ncut off";
  const wrong = "128 SYS\n80 DIA\n72 PUL";
  const groups = scoreNamed(
    [
      photo("a", "cuff", good, good, good),
      photo("b", "cuff", partly, partly, partly),
      photo("c", "cuff", wrong, wrong, wrong),
      photo("d", "cuff", good, wrong, good),
      // The display shows no pulse (the photo cuts it): a number offered there is wrong.
      photo("e", "cuff", good, good, good),
      { id: "f", group: "cuff real", model: { listRuns: [{ text: "120\n80\n72" }] } },
      { id: "g", group: "cuff real" },
    ],
    { a: cuff, b: cuff, c: cuff, d: cuff, e: { numbers: ["120", "80"] }, f: cuff, g: cuff },
  );
  expect(groups["cuff real"]).toEqual({
    photos: 6,
    numbers: { right: 14, wrong: 2, doubted: 1, person: 1, byOrder: 5, byOrderWrong: 0 },
    photo: { whole: 2, partly: 2, anyWrong: 2, nothing: 0 },
    unit: { right: 0, wrong: 0 },
  });
  expect(reportNamed(groups)).toContain("OFFERED AND WRONG 2");
  expect(reportNamed({})).toContain("no answers");
  const warm = scoreNamed([photo("t", "thermometer", "98.6 °F", "98.6 °F")], {
    t: { numbers: ["98.6"], unit: "F" },
  });
  expect(warm["thermometer real"].unit).toEqual({ right: 1, wrong: 0 });
});
