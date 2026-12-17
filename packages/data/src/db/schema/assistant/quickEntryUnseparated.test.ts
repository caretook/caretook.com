import type { QuickEntryContext, QuickEntryReading } from "./quickEntry";

import { describe, expect, test } from "vitest";
import { DEFAULT_SYMPTOMS, similarSymptoms } from "../timeline/symptomCatalog";
import { parseQuickEntry } from "./quickEntry";

// A run-on line, with no comma or "and", is cut where a new log begins: a
// vital's label with its value, a dose said of a known medication, or a
// symptom said as a capitalised sentence of its own after another log. Then
// the pieces read as soft pieces do: all clear, each its own part; else the
// logs lift out and the rest is one note. Cued and whole lines, prose, and
// doses inside a clause or planned never cut. The clock is fixed in
// America/Los_Angeles.

const MET = "11111111-1111-4111-8111-111111111111";
const LIS = "22222222-2222-4222-8222-222222222222";
const APAP = "33333333-3333-4333-8333-333333333333";
const LEE = "55555555-5555-4555-8555-555555555555";

/** Thursday, Nov 19, 2026, 8:00 in Los Angeles (16:00 UTC). */
const NOW = new Date("2026-11-19T16:00:00Z");

const context: QuickEntryContext = {
  now: NOW,
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "1 tablet" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
    {
      id: APAP,
      name: "Acetaminophen",
      strength: "500 mg",
      dose: "2 tablets",
      directions: "Tylenol, for pain",
    },
  ],
  providers: [{ id: LEE, name: "Dr. Sandra Lee", type: "clinician" }],
  symptoms: [{ name: "Hiccups" }, { name: "Knee pain" }],
};

const parse = (line: string) => parseQuickEntry(line, context).parts;
const action = (r: QuickEntryReading) => r.actions[0]!;
/** Each part's best kind and text. */
const read = (line: string) => parse(line).map((p) => [p.readings[0]!.kind, p.text]);

describe("a vital then a dose split", () => {
  test.each([
    ["bp 130/85 gave metformin", "bp 130/85", "gave metformin", "given"],
    ["bp 130/85 metformin given", "bp 130/85", "metformin given", "given"],
    ["hr 72 refused metformin", "hr 72", "refused metformin", "refused"],
    // "didn't take" reads as a refusal, as it does on its own.
    ["bp 130/85 didn't take metformin", "bp 130/85", "didn't take metformin", "refused"],
    ["bp 130/85 after lunch gave metformin", "bp 130/85 after lunch", "gave metformin", "given"],
  ])("%s", (line, vital, dose, status) => {
    const parts = parse(line);
    expect(parts.map((p) => [p.readings[0]!.kind, p.text])).toEqual([
      ["vital", vital],
      ["dose", dose],
    ]);
    expect(action(parts[1]!.readings[0]!)).toMatchObject({ type: "logDose", medicationId: MET, status });
  });

  test("vitals in a row stay one vital", () => {
    const parts = parse("bp 130/85 hr 72 gave metformin");
    expect(parts.map((p) => [p.readings[0]!.kind, p.text])).toEqual([
      ["vital", "bp 130/85 hr 72"],
      ["dose", "gave metformin"],
    ]);
    const vital = action(parts[0]!.readings[0]!);
    expect(vital.type === "logVital" && vital.readings.map((r) => r.type)).toEqual([
      "bloodPressure",
      "heartRate",
    ]);
  });

  test.each(["this morning gave metformin", "gave tylenol for fever 101"])(
    "%s stays one part: a time leads into the dose, a reason belongs to it",
    (line) => {
      expect(parse(line).map((p) => p.text)).toEqual([line]);
    },
  );

  test("a dose naming two medications reads as before", () => {
    expect(read("gave metformin lisinopril")).toEqual([["dose", "gave metformin lisinopril"]]);
  });
});

describe("a dose in a clause or planned is no cut", () => {
  test.each([
    ["bp 130/85 after metformin was given", "after metformin was given"],
    ["bp 130/85 after she took tylenol", "after she took tylenol"],
  ])("%s is one vital, the words in its note", (line, words) => {
    const parts = parse(line);
    expect(parts).toHaveLength(1);
    const top = parts[0]!.readings[0]!;
    expect(top.kind).toBe("vital");
    const vital = action(top);
    expect(vital.type === "logVital" && vital.note).toContain(words);
  });

  test("a future dose after a vital is one vital", () => {
    expect(read("bp 130/85 will take metformin later").map(([kind]) => kind)).toEqual(["vital"]);
  });

  test.each(["dr lee said to hold metformin", "remind me to give metformin at 8pm"])(
    "%s splits no dose off",
    (line) => {
      const parts = parse(line);
      expect(parts).toHaveLength(1);
      expect(parts[0]!.text).toBe(line);
    },
  );
});

describe("cued and whole lines are never cut", () => {
  test.each([
    ["todo give metformin at 8pm", "todo"],
    ["t: give metformin at 8pm", "todo"],
    ["n: bp 130/85 gave metformin", "note"],
    ["e: dr lee 2pm gave metformin", "event"],
  ])("%s is one %s", (line, kind) => {
    expect(read(line).map(([k]) => k)).toEqual([kind]);
  });

  test("a new medication keeps its line", () => {
    const parts = parse("new med aspirin 81 mg, take with metformin");
    expect(parts).toHaveLength(1);
    expect(parts[0]!.readings[0]!.newItem).toMatchObject({ kind: "medication" });
  });
});

describe("prose stays whole", () => {
  test.each(["gave her a bath and she slept", "took a walk after lunch", "she ate well gave her a bath"])(
    "%s is one note",
    (line) => {
      expect(read(line)).toEqual([["note", line]]);
    },
  );

  test("prose before a said dose stays a note, the dose lifted", () => {
    expect(read("she ate well gave metformin")).toEqual([
      ["note", "she ate well"],
      ["dose", "gave metformin"],
    ]);
  });
});

describe("a vital then a Med time split", () => {
  const MORNING = "77777777-7777-4777-8777-777777777777";
  const EVENING = "88888888-8888-4888-8888-888888888888";
  const BEDTIME = "99999999-9999-4999-8999-999999999999";
  // 8:00 in Los Angeles: Morning is due.
  const withPasses: QuickEntryContext = {
    ...context,
    passes: [
      { id: MORNING, name: "Morning", time: "08:00", due: true, open: 3 },
      { id: EVENING, name: "Evening", time: "20:00", open: 4 },
      { id: BEDTIME, name: "Bedtime", time: "22:00", open: 1 },
    ],
  };
  const parts = (line: string) => parseQuickEntry(line, withPasses).parts;

  test.each(["bp 130/85 gave evening meds", "bp 130/85 evening meds given"])("%s", (line) => {
    const [vital, dose, ...rest] = parts(line);
    expect(rest).toEqual([]);
    expect(vital!.text).toBe("bp 130/85");
    expect(vital!.readings[0]!.kind).toBe("vital");
    expect(action(dose!.readings[0]!)).toMatchObject({ type: "givePass", passId: EVENING });
  });

  test("a Med time with no name reads as it does alone", () => {
    const [vital, dose, ...rest] = parts("hr 72 gave meds");
    expect(rest).toEqual([]);
    expect([vital!.readings[0]!.kind, vital!.text]).toEqual(["vital", "hr 72"]);
    const alone = parts("gave meds")[0]!.readings[0]!;
    expect(dose!.text).toBe("gave meds");
    expect(action(alone)).toMatchObject({ type: "givePass", passId: MORNING });
    expect(action(dose!.readings[0]!)).toEqual(action(alone));
  });

  test.each([
    ["bp 130/85 after evening meds were given", "after evening meds were given"],
    ["bp 130/85 will give evening meds later", "will give evening meds later"],
    ["bp 130/85 skipped evening meds", "skipped evening meds"],
    ["bp 130/85 didn't take evening meds", "didn't take evening meds"],
    ["bp 130/85 no evening meds given", "no evening meds given"],
  ])("%s is one vital, the words in its note", (line, words) => {
    const [part, ...rest] = parts(line);
    expect(rest).toEqual([]);
    const top = part!.readings[0]!;
    expect(top.kind).toBe("vital");
    const vital = action(top);
    expect(vital.type === "logVital" && vital.note).toContain(words);
  });

  test.each([
    "bp 130/85 will have evening meds given",
    "bp 130/85 not all of the evening meds given",
    "bp 130/85 no doses of the evening meds given",
    "metformin given at evening med time",
    "metformin 500 mg tablets given",
    "metformin two pills given",
    "bp 130/85 will have her evening meds given",
    "half the evening meds given",
    "bp 130/85 only half of the evening meds given",
  ])("%s is one part with no Given all", (line) => {
    const [part, ...rest] = parts(line);
    expect(rest).toEqual([]);
    expect(part!.readings.flatMap((r) => r.actions).map((a) => a.type)).not.toContain("givePass");
  });

  test.each(["yesterday all of the evening meds given", "last night all of the evening meds given"])(
    "%s is one Given all, as before",
    (line) => {
      const [part, ...rest] = parts(line);
      expect(rest).toEqual([]);
      expect(action(part!.readings[0]!)).toMatchObject({ type: "givePass", passId: EVENING });
    },
  );

  test.each([
    "bp 130/85 yesterday evening meds given",
    "bp 130/85 yesterday gave evening meds",
    "bp 130/85 last night gave evening meds",
  ])("%s is one part, its time not left behind", (line) => {
    const [part, ...rest] = parts(line);
    expect(rest).toEqual([]);
    const passesNow = part!.readings
      .flatMap((r) => r.actions)
      .filter((a) => a.type === "givePass" && Date.parse(a.occurredAt) === NOW.getTime());
    expect(passesNow).toEqual([]);
  });

  test.each(["metformin pills given", "metformin tablets given", "metformin dose given"])(
    "%s is one metformin dose, no Given all",
    (line) => {
      const [part, ...rest] = parts(line);
      expect(rest).toEqual([]);
      expect(action(part!.readings[0]!)).toMatchObject({ type: "logDose", medicationId: MET });
      expect(part!.readings.flatMap((r) => r.actions).map((a) => a.type)).not.toContain("givePass");
    },
  );

  test("a medication's generic word after a vital stays with its dose", () => {
    const [vital, dose, ...rest] = parts("bp 130/85 gave metformin pills");
    expect(rest).toEqual([]);
    expect(vital!.readings[0]!.kind).toBe("vital");
    expect(action(dose!.readings[0]!)).toMatchObject({ type: "logDose", medicationId: MET });
  });

  test("a cued note is never cut", () => {
    expect(parts("n: bp 130/85 gave evening meds").map((p) => p.readings[0]!.kind)).toEqual(["note"]);
  });

  test.each([
    ["bp 130/85 gave evening meds pain 4", "Pain", 4, "pain 4"],
    ["bp 130/85 evening meds given nausea 3", "Nausea", 3, "nausea 3"],
    // "for pain" in a medication's directions doesn't make "pain" its name.
    ["bp 130/85 evening meds given pain 4", "Pain", 4, "pain 4"],
  ])("%s lifts the rated symptom after the Med time", (line, name, severity, text) => {
    const [vital, dose, symptom, ...rest] = parts(line);
    expect(rest).toEqual([]);
    expect(vital!.readings[0]!.kind).toBe("vital");
    expect(action(dose!.readings[0]!)).toMatchObject({ type: "givePass", passId: EVENING });
    expect(symptom!.text).toBe(text);
    expect(action(symptom!.readings[0]!)).toMatchObject({ type: "logSymptom", name, severity });
  });
});

describe("a rated symptom after another log split", () => {
  /** Each part's best reading's symptom name and severity, or its kind. */
  const shape = (line: string) =>
    parse(line).map((p) => {
      const top = action(p.readings[0]!);
      return top.type === "logSymptom" ? [top.name, top.severity, p.text] : [p.readings[0]!.kind, p.text];
    });

  test("a vital, a dose and a symptom", () => {
    expect(shape("bp 130/85 hr 72 gave metformin pain 4 left knee")).toEqual([
      ["vital", "bp 130/85 hr 72"],
      ["dose", "gave metformin"],
      ["Pain", 4, "pain 4 left knee"],
    ]);
  });

  test.each([
    ["gave metformin pain 4 left knee", ["dose", "gave metformin"], ["Pain", 4, "pain 4 left knee"]],
    ["bp 130/85 nausea 3", ["vital", "bp 130/85"], ["Nausea", 3, "nausea 3"]],
    ["bp 130/85 pain 4/10 left knee", ["vital", "bp 130/85"], ["Pain", 4, "pain 4/10 left knee"]],
    ["hr 72 hiccups 5", ["vital", "hr 72"], ["Hiccups", 5, "hiccups 5"]],
    ["gave metformin knee pain 4", ["dose", "gave metformin"], ["Knee pain", 4, "knee pain 4"]],
    ["bp 130/85 pain level 6", ["vital", "bp 130/85"], ["Pain", 6, "pain level 6"]],
    ["bp 130/85 pain 4 nausea 3", ["vital", "bp 130/85"], ["Pain", 4, "pain 4"], ["Nausea", 3, "nausea 3"]],
    ["bp 130/85 short of breath 4", ["vital", "bp 130/85"], ["Shortness of breath", 4, "short of breath 4"]],
  ])("%s", (line, ...expected) => {
    expect(shape(line)).toEqual(expected);
  });

  test.each([
    "gave tylenol for pain 6",
    "gave tylenol for back pain 6",
    "gave tylenol because of pain 6",
    "gave tylenol due to pain 6",
    "bp 130/85 ate 2 eggs",
    "gave metformin drank 3 glasses of water",
    "she was in pain all day",
    "pain 4 left knee",
    "c/o back pain 8",
    "back pain 8",
    "bad headache 7",
    "knee pain 4",
    "she ate well pain 4 left knee",
  ])("%s is one part, as before", (line) => {
    expect(parse(line).map((p) => p.text)).toEqual([line]);
  });

  test("a count after a dose verb is its amount, no symptom", () => {
    const parts = parse("hr 72 gave 2 tylenol");
    expect(parts.map((p) => p.text)).toEqual(["hr 72", "gave 2 tylenol"]);
    expect(action(parts[1]!.readings[0]!)).toMatchObject({
      type: "logDose",
      medicationId: APAP,
      amount: "2 tablets",
    });
  });

  // A negated passing says the symptom is still had: it is logged, rated.
  test.each([
    ["gave metformin pain 6 not resolved", ["dose", "gave metformin"], "Pain", 6],
    ["bp 130/80 headache 6 not gone", ["vital", "bp 130/80"], "Headache", 6],
    ["gave metformin pain 6 hasn't subsided", ["dose", "gave metformin"], "Pain", 6],
    ["bp 130/80 nausea 3 still not cleared", ["vital", "bp 130/80"], "Nausea", 3],
  ])("%s logs the symptom", (line, log, name, severity) => {
    const [first, second, ...rest] = shape(line);
    expect(rest).toEqual([]);
    expect(first).toEqual(log);
    expect(second!.slice(0, 2)).toEqual([name, severity]);
  });

  test.each(["took metformin Nausea not gone", "took metformin Nausea not resolved"])(
    "%s names only the symptom",
    (line) => {
      const parts = parse(line);
      expect(parts.map((p) => p.readings[0]!.kind)).toEqual(["dose", "symptom"]);
      expect(action(parts[1]!.readings[0]!)).toMatchObject({ type: "logSymptom", name: "Nausea" });
    },
  );

  // The negation turns round the passing, not the dose after it.
  test("pain 6 not resolved gave metformin logs the pain and a plain dose", () => {
    const parts = parse("pain 6 not resolved gave metformin");
    expect(parts.map((p) => action(p.readings[0]!))).toMatchObject([
      { type: "logSymptom", name: "Pain", severity: 6 },
      { type: "logDose", medicationId: MET, status: "given", note: null },
    ]);
  });

  // A "no" about a symptom says nothing of the dose said after it, nor one
  // past another dose's verb; one before the medication's name still skips it.
  test.each([
    ["gave metformin no pain tylenol given", [MET, "given"], [APAP, "given"]],
    ["no nausea lisinopril given", [LIS, "given"]],
    ["gave lisinopril no tylenol given", [LIS, "given"], [APAP, "skipped"]],
    ["no pain tylenol given skipped lisinopril", [APAP, "given"], [LIS, "skipped"]],
  ])("%s", (line, ...doses) => {
    const logged = parse(line).flatMap((p) => p.readings[0]!.actions.filter((a) => a.type === "logDose"));
    expect(logged.map((a) => [a.medicationId, a.status])).toEqual(doses);
  });

  // The words before the symptom must read as their log, whole: a note, a
  // time, a negation or a plan there keeps the symptom with them.
  test.each([
    "bp 130/85 she said no pain 4",
    "bp 130/85 no pain 4",
    "bp 130/85 yesterday pain 4",
    "bp 130/85 will check pain 4",
    "bp 130/85 after lunch pain 4",
    "gave metformin with food pain 4",
  ])("%s makes no symptom part", (line) => {
    const symptoms = parse(line).filter((p) => p.readings[0]!.kind === "symptom");
    expect(symptoms).toEqual([]);
  });

  // A number the clock takes is no severity: the line stays one vital at that time.
  test.each([
    ["bp 130/85 pain at 4 am", "2026-11-19T12:00:00.000Z"],
    ["bp 130/85 pain 4 pm", "2026-11-19T00:00:00.000Z"],
  ])("%s is one vital at its time", (line, at) => {
    const [part, ...rest] = parse(line);
    expect(rest).toEqual([]);
    expect(action(part!.readings[0]!)).toMatchObject({ type: "logVital", occurredAt: at });
  });
});

describe("two dictated things with nothing between them", () => {
  /** Each part's best reading: a dose's medication, status, amount and time; a symptom's name and time; or its kind. */
  const shape = (line: string) =>
    parse(line).map((p) => {
      const top = action(p.readings[0]!);
      if (top.type === "logDose") return [top.medicationId, top.status, top.amount, top.occurredAt];
      if (top.type === "logSymptom") return [top.name, top.severity, top.occurredAt];
      return [p.readings[0]!.kind];
    });
  const now = NOW.toISOString();

  test.each([
    ["Fatigue last night, eight out of 10 Metformin was given on an empty stomach", "eight out of 10"],
    ["Dizzy at noon. A four Metformin refused", "four"],
  ])("%s: the rating's number is no amount", (line) => {
    const doses = parse(line).flatMap((p) => p.readings[0]!.actions.filter((a) => a.type === "logDose"));
    expect(doses).toHaveLength(1);
    expect(doses[0]).toMatchObject({ medicationId: MET, amount: "1 tablet" });
  });

  test.each([
    [
      "The lisinopril was taken with a full glass of water Metformin held",
      [LIS, "given", "1 tablet", now],
      [MET, "skipped", "1 tablet", now],
    ],
    [
      "Her metformin has been administered Lisinopril given",
      [MET, "given", "1 tablet", now],
      [LIS, "given", "1 tablet", now],
    ],
  ])("%s: a dose said after a finished one is its own", (line, ...expected) => {
    expect(shape(line)).toEqual(expected);
  });

  test("an amount opening a dose said after its name stays its amount", () => {
    expect(shape("One tablet of metformin was given at 8 pm")).toEqual([
      [MET, "given", "One tablet", "2026-11-19T04:00:00.000Z"],
    ]);
  });

  test.each([
    [
      "I just gave Mom her Tylenol Vomited at 6:45 a.m.",
      [APAP, "given", "2 tablets", now],
      ["Vomited", null, "2026-11-19T14:45:00.000Z"],
    ],
    [
      "She had a headache this morning Nausea with sweating",
      ["Headache", null, "2026-11-19T16:00:00.000Z"],
      ["Nausea with sweating", null, now],
    ],
  ])("%s: a symptom said as its own sentence is its own, at its own time", (line, ...expected) => {
    expect(shape(line).filter((s) => s.length > 1)).toEqual(expected);
  });

  test.each([
    // Lower case is no sentence's start: a typed run-on reads as before.
    "gave tylenol vomited at 6:45",
    // A reason or a negation before the symptom keeps it with the dose.
    "gave tylenol for Headache",
    "gave tylenol no Headache",
    "took metformin without Nausea",
    "took metformin with no Nausea",
    "took metformin minus Nausea",
    "took metformin free of Nausea",
    "took metformin denies Nausea",
    "gave metformin denied Nausea",
    "gave metformin without any Nausea",
    "gave metformin with no more Nausea",
    "gave metformin to prevent Nausea",
    "gave metformin for Nausea",
    "gave metformin against Nausea",
    "took metformin Without Nausea",
    "took metformin Without Chest Pain",
    // Its own words may take it back.
    "took metformin Nausea did not occur",
    "took metformin Nausea didn't happen",
    "took metformin Nausea not present",
    "took metformin Nausea none",
    "took metformin Nausea denied",
    "took metformin Nausea absent",
    "took metformin Nausea gone",
    "took metformin Nausea resolved",
    "gave metformin gave lisinopril Chest Pain no longer",
    "metformin given lisinopril held Headache 6 did not occur",
    "took metformin headache 6 resolved",
    // Words after it may take it back.
    "gave tylenol Tingling in the right arm, um, no, not really",
  ])("%s logs no symptom", (line) => {
    expect(parse(line).filter((p) => p.readings[0]!.kind === "symptom")).toEqual([]);
  });
  test.each([
    ["took metformin without Nausea", "without Nausea"],
    ["took metformin denies Nausea", "denies Nausea"],
  ])("%s keeps the absent symptom in the dose's note", (line, note) => {
    const [part, ...rest] = parse(line);
    expect(rest).toEqual([]);
    expect(action(part!.readings[0]!)).toMatchObject({ type: "logDose", medicationId: MET, note });
  });

  // A symptom said in several capitalised words is cut at the first of them, never inside.
  test.each([
    ["gave metformin Chest Pain", "Chest Pain"],
    ["gave metformin Lower Back Pain", "Lower Back Pain"],
  ])("%s keeps the symptom's words together", (line, symptom) => {
    const parts = parse(line);
    expect(parts.map((p) => p.text)).toEqual(["gave metformin", symptom]);
    expect(action(parts[0]!.readings[0]!)).toMatchObject({ type: "logDose", medicationId: MET, note: null });
    expect(action(parts[1]!.readings[0]!)).toMatchObject({ type: "logSymptom", name: symptom });
  });
  test("a medication's name is never a symptom's first word", () => {
    expect(
      parse("gave metformin Lisinopril Bad Headache 7").filter((p) => p.readings[0]!.kind === "symptom"),
    ).toEqual([]);
  });

  // A verb said after a medication its own verb already took opens the next dose.
  test.each([
    ["gave metformin refused lisinopril", "refused"],
    ["gave metformin skipped lisinopril", "skipped"],
    ["gave metformin held lisinopril", "skipped"],
    ["took metformin declined lisinopril", "refused"],
    ["refused metformin given lisinopril", "given"],
  ])("%s is two doses, each its own status", (line, status) => {
    const [first, second, ...rest] = parse(line);
    expect(rest).toEqual([]);
    const before = line.split(" ")[0] === "refused" ? "refused" : "given";
    expect(action(first!.readings[0]!)).toMatchObject({
      type: "logDose",
      medicationId: MET,
      status: before,
      note: null,
    });
    expect(action(second!.readings[0]!)).toMatchObject({
      type: "logDose",
      medicationId: LIS,
      status,
      note: null,
    });
  });

  // Words that say a dose went down without a giving verb finish it too: the
  // verb after opens the next dose, as it does after "and".
  test.each([
    ["mom had metformin", "refused lisinopril"],
    ["had her metformin", "declined lisinopril"],
    ["got metformin", "held lisinopril"],
    ["metformin is in", "refused lisinopril"],
    ["metformin went in", "refused lisinopril"],
  ])("%s %s reads as it does with and between", (done, next) => {
    const doses = (line: string) =>
      parse(line).flatMap((p) => (p.readings[0]!.kind === "dose" ? [action(p.readings[0]!)] : []));
    const separated = doses(`${done} and ${next}`);
    expect(separated.at(-1)).toMatchObject({
      medicationId: LIS,
      status: next.startsWith("held") ? "skipped" : "refused",
    });
    expect(doses(`${done} ${next}`)).toEqual(separated);
  });

  // A dose said with "had" after another medication's opens its own part, with who had it; a name
  // "had" took is no part of the name a verb said after it follows.
  test.each([
    [
      "I gave my wife her Tylenol about an hour ago She's had two tabs of metformin Administered one tablet of listen a pril",
      [APAP, "given"],
      [MET, "given"],
    ],
    [
      "gave tylenol mom had her metformin refused lisinopril",
      [APAP, "given"],
      [MET, "given"],
      [LIS, "refused"],
    ],
    ["had her metformin Lisinopril was refused", [MET, "given"], [LIS, "refused"]],
  ])("%s keeps every dose, each its own status", (line, ...expected) => {
    const doses = parse(line).flatMap((p) => {
      const top = action(p.readings[0]!);
      return top.type === "logDose" ? [[top.medicationId, top.status]] : [];
    });
    expect(doses).toEqual(expected);
  });

  test("a said-after verb with no medication after it stays with the finished dose", () => {
    const doses = parse("gave metformin skipped Nausea").filter((p) => p.readings[0]!.kind !== "symptom");
    expect(doses.map((p) => p.text)).toEqual(["gave metformin skipped"]);
    expect(action(doses[0]!.readings[0]!)).toMatchObject({ type: "logDose", medicationId: MET });
  });
  test("a symptom whose words hold a negation of their own still cuts", () => {
    expect(read("took metformin Nausea could not eat")).toEqual([
      ["dose", "took metformin"],
      ["symptom", "Nausea could not eat"],
    ]);
  });
});

describe("a symptom's name against the group's catalog", () => {
  // Its card saves a name close to a catalog one as that one (`similarSymptoms`).
  const catalog = DEFAULT_SYMPTOMS.map((name) => ({ name }));
  const saved = (line: string) =>
    parse(line).flatMap((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logSymptom" ? [similarSymptoms(a.name, catalog).similar[0]?.name ?? a.name] : [];
    });

  test.each([
    ["He was sweating at 4 AM today", "Sweating"],
    ["sweats", "Sweats"],
    ["sweaty", "Sweaty"],
  ])("%s is never Swelling", (line, name) => {
    expect(saved(line)).toEqual([name]);
  });

  test("a misspelled Swelling is still Swelling", () => {
    expect(saved("sweling 5/10")).toEqual(["Swelling"]);
  });
});

describe("chat and leftover words around a dose", () => {
  const LAT = "66666666-6666-4666-8666-666666666666";
  const LAC = "77777777-7777-4777-8777-777777777777";
  const FUR = "88888888-8888-4888-8888-888888888888";
  const doseContext: QuickEntryContext = {
    ...context,
    medications: [
      ...context.medications,
      { id: LAT, name: "Latanoprost", strength: "0.005%", dose: "1 drop" },
      { id: LAC, name: "Lactulose", strength: null, dose: "15 ml", directions: "Syrup, after dinner" },
      { id: FUR, name: "Furosemide", strength: "40 mg", dose: "1 tablet", directions: "Lasix, for swelling" },
    ],
  };
  /** Each part's best reading: a dose's medication, status, amount and note; else its kind and text. */
  const entries = (line: string) =>
    parseQuickEntry(line, doseContext).parts.map((p) => {
      const a = action(p.readings[0]!);
      return a.type === "logDose"
        ? [a.medicationId, a.status, a.amount, a.note]
        : [p.readings[0]!.kind, p.text];
    });

  test.each([
    ["I gave her one tablet of metformin.", MET, "one tablet"],
    ["Her lactulose has been administered.", LAC, "15 ml"],
    ["I gave mom her lisinopril.", LIS, "1 tablet"],
    ["hiya just gave our lady her latanoprost, nothing exciting", LAT, "1 drop"],
    ["right so 2 of the lasix for mom, two whole tabs, ok bye", FUR, "2 tablets"],
  ])("%s is one given dose with no note", (line, medication, amount) => {
    expect(entries(line)).toEqual([[medication, "given", amount, null]]);
  });

  test("what it took after the dose is its note, the chat goes", () => {
    expect(entries("ok mom took the lisinopril, only took 3 tries and a cookie lol")).toEqual([
      [LIS, "given", "1 tablet", "only took 3 tries and a cookie"],
    ]);
  });

  test("the same medication named again is one dose", () => {
    expect(entries("I gave her the syrup, the lactulose.")).toEqual([[LAC, "given", "15 ml", null]]);
  });

  test("an effect after the dose stays its note, the chat around it goes", () => {
    expect(
      entries(
        "Well, she took the lisinopril, and I'll tell you, she coughed a good deal after it, poor thing.",
      ),
    ).toEqual([[LIS, "given", "1 tablet", "she coughed a good deal after it"]]);
  });

  test.each([
    ["gave metformin with food", [[MET, "given", "1 tablet", "with food"]]],
    [
      "gave metformin and lisinopril",
      [
        [MET, "given", "1 tablet", null],
        [LIS, "given", "1 tablet", null],
      ],
    ],
    [
      "gave metformin; she slept well",
      [
        [MET, "given", "1 tablet", null],
        ["note", "she slept well"],
      ],
    ],
  ])("%s reads as before", (line, expected) => {
    expect(entries(line)).toEqual(expected);
  });

  // "ER" (the emergency room) and "PT" (physical therapy) say something: no chat or filler takes them.
  test.each([
    ["gave metformin before going to the ER", [[MET, "given", "1 tablet", "before going to the ER"]]],
    ["gave metformin, took her to the ER after", [[MET, "given", "1 tablet", "took her to the ER after"]]],
    [
      "gave metformin, she is in the ER now",
      [
        [MET, "given", "1 tablet", null],
        ["note", "she is in the ER now"],
      ],
    ],
    [
      "gave metformin, she is at PT now",
      [
        [MET, "given", "1 tablet", null],
        ["note", "she is at PT now"],
      ],
    ],
  ])("%s keeps its ER or PT", (line, expected) => {
    expect(entries(line)).toEqual(expected);
  });

  test.each(["Metformin is done for this pt.", "Pt had her metformin."])(
    "%s: pt is the patient, no note",
    (line) => {
      expect(entries(line)).toEqual([[MET, "given", "1 tablet", null]]);
    },
  );
});
