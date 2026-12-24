import { expect, test } from "vitest";
import {
  cutCheck,
  cutsOf,
  kindOf,
  parseAnswer,
  readList,
  reportCutCheck,
  reportList,
  reportModel,
  scoreList,
  scoreModel,
  slips,
  sureOf,
} from "./displayModel.mjs";

const runs = (...texts) => texts.map((text) => (text === null ? { failed: "timeout" } : { text }));

test("an answer is read only when it is the one line asked for", () => {
  expect(parseAnswer("cuff", "SYS=120 DIA=80 PULSE=72")).toEqual([120, 80, 72]);
  expect(parseAnswer("cuff", " SYS=120 DIA=none PULSE=72\n")).toEqual([120, null, 72]);
  expect(parseAnswer("thermometer", "TEMP=36.8 UNIT=C")).toEqual([36.8]);
  expect(parseAnswer("scale", "WEIGHT=104.2 UNIT=none")).toEqual([104.2]);
  // A sentence, a missing or extra reading, another order, a letter among the digits: nothing.
  expect(parseAnswer("cuff", "The screen shows SYS=120 DIA=80 PULSE=72")).toBeNull();
  expect(parseAnswer("cuff", "SYS=120 DIA=80")).toBeNull();
  expect(parseAnswer("cuff", "DIA=80 SYS=120 PULSE=72")).toBeNull();
  expect(parseAnswer("oximeter", "SPO2=9B PULSE=72")).toBeNull();
  expect(parseAnswer("oximeter", "SPO2=98% PULSE=72")).toBeNull();
  expect(parseAnswer("scale", "WEIGHT=104.2 UNIT=stone")).toBeNull();
  expect(parseAnswer("clock", "TIME=10")).toBeNull();
});

test("a reading is sure only when every answer agrees and it is plausible", () => {
  const good = "SYS=120 DIA=80 PULSE=72";
  expect(sureOf("cuff", runs(good, good, good))).toEqual({ values: [120, 80, 72] });
  expect(sureOf("cuff", runs(good, good, "SYS=128 DIA=80 PULSE=72"))).toEqual({ notSure: "disagree" });
  expect(sureOf("cuff", runs(good, null, good))).toEqual({ notSure: "failed" });
  expect(sureOf("cuff", runs(good, "about 120 over 80", good))).toEqual({ notSure: "form" });
  const hidden = "SYS=120 DIA=none PULSE=72";
  expect(sureOf("cuff", runs(hidden, hidden, hidden))).toEqual({ notSure: "notShown" });
  // The upper under the lower, and a number no body gives.
  const swapped = "SYS=80 DIA=120 PULSE=72";
  expect(sureOf("cuff", runs(swapped, swapped, swapped))).toEqual({ notSure: "implausible" });
  const hot = "TEMP=368 UNIT=C";
  expect(sureOf("thermometer", runs(hot, hot, hot))).toEqual({ notSure: "implausible" });
  expect(sureOf("cuff", runs(good))).toEqual({ notSure: "runs" });
});

test("the counts put a wrong and sure reading first", () => {
  const good = "SPO2=97 PULSE=64";
  const wrong = "SPO2=91 PULSE=64";
  const photos = [
    { id: "a", group: "oximeter real", model: { runs: runs(good, good, good) } },
    { id: "b", group: "oximeter real", model: { runs: runs(wrong, wrong, wrong) } },
    { id: "c", group: "oximeter real", model: { runs: runs(good, wrong, good) } },
    { id: "d", group: "oximeter real" },
  ];
  const known = { numbers: ["97", "64"] };
  const groups = scoreModel(photos, { a: known, b: known, c: known, d: known });
  expect(groups["oximeter real"]).toEqual({
    photos: 3,
    right: 1,
    wrong: 1,
    notSure: { disagree: 1 },
    single: { right: 5, wrong: 4, none: 0 },
    kind: { right: 0, wrong: 0, notSure: 0, unasked: 3 },
  });
  expect(reportModel(groups).split("\n")[0]).toContain("WRONG AND SURE 1");
  expect(reportModel({})).toContain("no answers");
});

test("the kind of device is sure only when every answer names the same one of the list", () => {
  expect(kindOf(runs("cuff", "Cuff.", " cuff "))).toEqual({ kind: "cuff" });
  expect(kindOf(runs("cuff", "scale", "cuff"))).toEqual({ notSure: "disagree" });
  expect(kindOf(runs("a blood pressure monitor", "cuff", "cuff"))).toEqual({ notSure: "form" });
  expect(kindOf(runs("can't tell", "can't tell", "can't tell"))).toEqual({ notSure: "cantTell" });
  expect(kindOf(runs("cuff", null, "cuff"))).toEqual({ notSure: "form" });
  const good = "WEIGHT=70.5 UNIT=kg";
  const photo = (id, ...kinds) => ({
    id,
    group: "scale real",
    model: { runs: runs(good, good, good), kindRuns: runs(...kinds) },
  });
  const known = { numbers: ["70.5"] };
  const groups = scoreModel(
    [
      photo("a", "scale", "scale", "scale"),
      photo("b", "cuff", "cuff", "cuff"),
      photo("c", "scale", "other", "scale"),
    ],
    { a: known, b: known, c: known },
  );
  expect(groups["scale real"].kind).toEqual({ right: 1, wrong: 1, notSure: 1, unasked: 0 });
  expect(reportModel(groups)).toContain("with no hint: right 1, wrong and sure 1, not sure 1");
});

test("a plain list is cut into the kind's numbers only when one cut is plausible", () => {
  // Rows, single digits or a space inside a number: the digits in order decide.
  expect(readList("cuff", "120\n80\n72")).toEqual({ read: [120, 80, 72], by: "cut" });
  expect(readList("cuff", "1, 2, 0, 8, 0, 7, 2")).toEqual({ read: [120, 80, 72], by: "cut" });
  expect(readList("cuff", "12 0\n80\n72")).toEqual({ read: [120, 80, 72], by: "cut" });
  expect(readList("thermometer", "3, 6, 8")).toEqual({ read: [36.8], unit: "C", by: "cut" });
  expect(readList("thermometer", "986")).toEqual({ read: [98.6], unit: "F", by: "cut" });
  expect(readList("oximeter", "97\n64")).toEqual({ read: [97, 64], by: "cut" });
  // A clock's line is left out; a digit short, a memory number among them, or nothing: the person settles it.
  expect(readList("cuff", "10:42\n120\n80\n72")).toEqual({ read: [120, 80, 72], by: "cut" });
  expect(readList("cuff", "12\n80\n72")).toEqual({ none: true });
  expect(readList("cuff", "120\n80\n01\n72")).toEqual({ none: true });
  expect(readList("cuff", "I can't read it")).toEqual({ none: true });
  expect(readList("cuff", null)).toEqual({ none: true });
  // Any weight is plausible, so only the point as it came breaks the tie; without it, several.
  expect(readList("scale", "1042")).toEqual({ several: 2 });
  expect(readList("scale", "104.2")).toEqual({ read: [104.2], by: "rows" });
  // A digit a line, the point on a line of its own: still the answer's own point.
  expect(readList("scale", "1\n0\n4\n.\n2")).toEqual({ read: [104.2], by: "rows" });
  expect(readList("glucose", "7\n.\n8")).toEqual({ read: [7.8], unit: "mmol/L", by: "rows" });
  expect(cutsOf("cuff", "1208072")).toHaveLength(1);
  // A glucose meter: one number in either unit, told apart by the point as it came; HI or LO is the person's.
  expect(readList("glucose", "128")).toEqual({ read: [128], unit: "mg/dL", by: "cut" });
  expect(readList("glucose", "7.8")).toEqual({ read: [7.8], unit: "mmol/L", by: "rows" });
  expect(readList("glucose", "10:42\n12-24\n104")).toEqual({ read: [104], unit: "mg/dL", by: "cut" });
  expect(readList("glucose", "HI")).toEqual({ none: true });
  // A decimal comma is the reading's point, never a break between two numbers.
  expect(readList("glucose", "5,6")).toEqual({ read: [5.6], unit: "mmol/L", by: "rows" });
  expect(readList("oximeter", "97, 64")).toEqual({ read: [97, 64], by: "cut" });
  expect(readList("thermometer", "9, 8, 6")).toEqual({ read: [98.6], unit: "F", by: "cut" });
  expect(readList("glucose", "12")).toEqual({ none: true });
  expect(parseAnswer("glucose", "GLUCOSE=104 UNIT=mg/dL")).toEqual([104]);
});

test("the plain list's counts put a single wrong cut apart", () => {
  const photo = (id, ...texts) => ({ id, group: "cuff real", model: { listRuns: runs(...texts) } });
  const known = { numbers: ["120", "80", "72"] };
  const good = "120\n80\n72";
  const groups = scoreList(
    [
      photo("a", good, "1 2 0 8 0 7 2", good),
      photo("b", "128\n80\n72", "128\n80\n72", "128\n80\n72"),
      photo("c", good, "12\n80\n72", null),
      { id: "d", group: "cuff real", model: { runs: [] } },
    ],
    { a: known, b: known, c: known, d: known },
  );
  expect(groups["cuff real"]).toEqual({
    photos: 3,
    answers: 8,
    failed: 1,
    digits: { right: 4, wrong: 4 },
    cut: { right: 4, wrong: 3, several: 0, none: 1, byRows: 0 },
    unit: { right: 0, wrong: 0 },
    sure: { right: 1, wrong: 1, notSure: 1 },
  });
  expect(reportList(groups)).toContain("ONE CUT AND WRONG 3");
  expect(reportList({})).toContain("no answers");
  const warm = scoreList([{ id: "t", group: "thermometer real", model: { listRuns: runs("98.6", "986") } }], {
    t: { numbers: ["98.6"], unit: "F" },
  });
  expect(warm["thermometer real"].unit).toEqual({ right: 2, wrong: 0 });
});

test("a slipped digit is mostly caught on a cuff, and the made-up readings read clean", () => {
  expect(slips("120").sort()).toEqual(["10", "102", "1120", "12", "1200", "1220", "20", "210"].sort());
  const kinds = cutCheck();
  for (const device of ["cuff", "oximeter", "thermometer"])
    expect(kinds[device].clean).toBe(kinds[device].readings);
  expect(kinds.cuff.caught).toBeGreaterThan(kinds.cuff.missed * 3);
  // One number with its point where the display has it reads clean; its slips mostly stay plausible.
  for (const device of ["scale", "glucose"]) expect(kinds[device].clean).toBe(kinds[device].readings);
  expect(kinds.scale.missed).toBeGreaterThan(kinds.scale.caught);
  expect(reportCutCheck(kinds)).toContain("MISSED");
});
