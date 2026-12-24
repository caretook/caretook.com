import { expect, test } from "vitest";
import { kindOf, parseAnswer, reportModel, scoreModel, sureOf } from "./displayModel.mjs";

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
