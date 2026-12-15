import type { QuickEntryReading } from "../../src/db/schema/assistant/quickEntry";
import type { Entry, Phrase } from "./phrases";
import type { Combo } from "./combos";
import type { Reader, ReadEntry } from "./score";

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";
import { scoreCombo } from "./combos";
import { CAST, checkLists, loadLists } from "./phrases";
import { entriesOf, scoreLine, scorePhrase, signatureOf, summarize } from "./score";

// The suite's own scoring, on made-up readings: never Jot's parser, so a
// change to how Jot reads can't fail these.

const dose = (over: Partial<Extract<Entry, { kind: "dose" }>> = {}): Entry => ({
  kind: "dose",
  medication: "Metformin",
  status: "given",
  time: "now",
  ...over,
});
const symptom = (over: Partial<Extract<Entry, { kind: "symptom" }>> = {}): Entry => ({
  kind: "symptom",
  name: "Pain",
  time: "now",
  ...over,
});
const signatures = (read: ReadEntry[], expected: Entry[]) => scoreLine(read, expected).map(signatureOf);

describe("pairing", () => {
  test("entries pair by likeness when the order differs", () => {
    const expected = [
      dose({ note: "with food" }),
      dose({ medication: "Lisinopril" }),
      symptom({ name: "Cough" }),
    ];
    const read = [
      symptom({ name: "Cough" }),
      dose({ medication: "Lisinopril" }),
      dose({ note: "with food", status: "refused" }),
    ];
    expect(signatures(read, expected)).toEqual(["dose · status · wrong"]);
  });

  test("a missing and an extra entry", () => {
    expect(signatures([dose(), dose({ medication: "Lisinopril" })], [dose(), symptom()])).toEqual([
      "symptom · missing",
      "dose · extra",
    ]);
  });
});

describe("fields", () => {
  test.each<[string, string, string[]]>([
    ["left knee", "Left  knee!", []],
    ["left knee", "left knee.", ["symptom · note · final period"]],
    ["left knee.", "left knee.", []],
    ["left knee", "in the left knee.", ["symptom · note · too long"]],
    ["left knee", "knee", ["symptom · note · too short"]],
    ["left knee", "right knee", ["symptom · note · wrong"]],
  ])("a note %j read as %j", (want, got, expected) => {
    expect(signatures([symptom({ note: got })], [symptom({ note: want })])).toEqual(expected);
  });

  test("any part of a day said is right anywhere in that part, a night up to the next morning", () => {
    const at = (day: string, clock: string) => [dose({ time: { day, at: clock } })];
    const morning = [dose({ time: { day: "2026-11-19", part: "morning" } })];
    expect(signatures(at("2026-11-19", "05:00"), morning)).toEqual([]);
    expect(signatures(at("2026-11-19", "12:00"), morning)).toEqual(["dose · time · wrong"]);
    expect(signatures(at("2026-11-18", "08:00"), morning)).toEqual(["dose · time · wrong"]);
    const night = [dose({ time: { day: "2026-11-18", part: "night" } })];
    expect(signatures(at("2026-11-19", "02:00"), night)).toEqual([]);
    expect(signatures(at("2026-11-18", "02:00"), night)).toEqual(["dose · time · wrong"]);
  });

  test.each<[string | undefined, string | undefined, string[]]>([
    // Metformin's usual amount is 1 tablet.
    [undefined, undefined, []],
    [undefined, "1 tablet", []],
    [undefined, "2 tablets", ["dose · amount · unasked"]],
    ["1 tablet", undefined, ["dose · amount · missing"]],
    ["1.5 tablets", "one and a half tabs", []],
    ["half a tablet", "1/2", []],
    ["5 ml", "5 mg", ["dose · amount · wrong"]],
    ["2 tablets", "12 tablets", ["dose · amount · wrong"]],
    ["a tablet and a half", "1.5 tablets", []],
    ["a tablet and a half", "half a tablet", ["dose · amount · wrong"]],
    ["three quarters of a tablet", "0.75", []],
    ["one and three quarters", "1 3/4 tablets", []],
    ["twenty five mg", "25 mg", []],
    ["five hundred milligrams", "500 mg", []],
    ["twelve units", "12 units", []],
    ["two thousand one hundred and twenty five", "2,125", []],
    ["tablet and a half", "1.5 tablets", []],
    ["tablet and a half", "half a tablet", ["dose · amount · wrong"]],
    ["a couple of tablets", "2", []],
    ["40 mg half tablet", "40.5 mg", ["dose · amount · wrong"]],
    // Two numbers aren't one amount.
    ["500 mg 2 tablets", "502 mg", ["dose · amount · wrong"]],
  ])("an amount %j read as %j", (want, got, expected) => {
    expect(signatures([dose({ amount: got })], [dose({ amount: want })])).toEqual(expected);
  });
});

test("a reading Save would refuse isn't right, though its fields are", () => {
  const reading: QuickEntryReading = {
    kind: "dose",
    label: "Dose",
    actions: [
      {
        type: "logDose",
        medicationId: CAST.medications[0].id,
        status: "given",
        amount: "1 tablet",
        occurredAt: CAST.now.toISOString(),
      },
    ],
    confidence: 1,
    warnings: [],
  };
  const read = (over: Partial<QuickEntryReading>) =>
    entriesOf({ parts: [{ text: "", readings: [{ ...reading, ...over }] }] });
  const warnings = [{ message: "Choose the amount", blocking: true }];
  expect(signatures(read({}), [dose()])).toEqual([]);
  expect(signatures(read({ warnings }), [dose()])).toEqual(["dose · blocked"]);
  expect(signatures(read({ warnings, asksAmount: true }), [dose()])).toEqual(["dose · amount · blocked"]);
});

const phrase = (over: Partial<Phrase> = {}): Phrase => ({
  id: "a",
  line: "sore",
  expected: [symptom()],
  ...over,
});
const list = (phrases: Phrase[], over: object = {}) => ({
  name: "made-up",
  kind: "known" as const,
  voice: "typed" as const,
  version: 1,
  date: "2026-11-19",
  prompt: "Made up",
  phrases,
  ...over,
});

describe("sorted lines", () => {
  const score = (p: Phrase, read: ReadEntry[]) => {
    const result = scorePhrase(list([p]), p, () => read);
    return { right: result.right, summary: summarize([list([p])], [result]) };
  };

  test("an exception's second reading is right, and a third is a new problem", () => {
    const p = phrase({
      sorted: { as: "exception", why: "Either is fine", accept: [symptom({ name: "Ache" })] },
    });
    expect(score(p, [symptom()]).right).toBe(true);
    expect(score(p, [symptom({ name: "Ache" })]).right).toBe(true);
    const third = score(p, [symptom({ name: "Cough" })]);
    expect(third.right).toBe(false);
    expect(third.summary.problems).toMatchObject([{ signature: "symptom · name · wrong", status: "new" }]);
  });

  test("a known bug is a sorted problem until it reads right, then it is fixed", () => {
    const p = phrase({ sorted: { as: "bug", item: "B-1" } });
    const failing = score(p, []).summary;
    expect(failing.problems).toMatchObject([{ status: "sorted", items: ["B-1"] }]);
    expect(failing.fixed).toEqual([]);
    const passing = score(p, [symptom()]).summary;
    expect(passing.problems).toEqual([]);
    expect(passing.fixed).toMatchObject([{ id: "a", item: "B-1" }]);
  });

  test("a question counts as wrong even when it reads as expected", () => {
    expect(score(phrase({ sorted: { as: "question", ask: "Which?" } }), [symptom()]).right).toBe(false);
  });
});

test("fixing a bug's phrase alone counts no line against the joining, and keeps its mark till the lines read it", () => {
  const given = phrase({ id: "m", line: "gave metformin", expected: [dose()] });
  const bug = phrase({ id: "p", line: "pain", sorted: { as: "bug", item: "B-1" } });
  const lists = [list([given, bug])];
  const pair: Combo = { voice: "typed", phrases: [given, bug], separators: [", "] };
  const run = (read: Reader) =>
    summarize(lists, [
      ...[given, bug].map((p) => scorePhrase(lists[0]!, p, read)),
      scoreCombo(pair, read, { pass: "fixed", order: "forward" }),
    ]);
  // "pain" is lost wherever it stands, then read alone, then beside "gave metformin" too.
  const broken: Reader = (line) => (line.includes("gave metformin") ? [dose()] : []);
  const alone: Reader = (line) => (line === "pain" ? [symptom()] : broken(line));
  const both: Reader = (line) => [...broken(line), ...(line.includes("pain") ? [symptom()] : [])];

  expect(run(broken).sets).toMatchObject([{ joining: 0 }]);
  const fixedAlone = run(alone);
  expect(fixedAlone.lists[0]!.lines).toEqual({ right: 2, of: 2 });
  expect(fixedAlone.sets).toMatchObject([{ sizes: { 2: { right: 0, of: 1 } }, joining: 0 }]);
  expect(fixedAlone.problems).toMatchObject([
    { signature: "symptom · missing", status: "sorted", ids: ["p"] },
  ]);
  expect(fixedAlone.fixed).toEqual([]);
  expect(fixedAlone.unreached).toEqual([
    { id: "p", line: "pain", item: "B-1", lines: 1, example: "gave metformin, pain" },
  ]);
  const fixed = run(both);
  expect(fixed.fixed).toEqual([{ id: "p", line: "pain", item: "B-1" }]);
  expect(fixed.unreached).toEqual([]);
});

test("a crash fails its line and the rest still run", () => {
  const phrases = [phrase(), phrase({ id: "b", line: "fine" })];
  const results = phrases.map((p) =>
    scorePhrase(list(phrases), p, (line) => {
      if (line === "sore") throw new Error("boom");
      return [symptom()];
    }),
  );
  const summary = summarize([list(phrases)], results);
  expect(summary.lists[0]).toMatchObject({
    lines: { right: 1, of: 2 },
    fields: { "symptom name": { right: 1, of: 2 } },
  });
  expect(summary.problems).toMatchObject([{ signature: "line · crash", ids: ["a"] }]);
});

describe("loading", () => {
  const cell = { persona: "a", style: "b", cell: "c" };
  const load = (phrases: object[], over: object = { kind: "symptom" }) =>
    checkLists([{ file: "made-up.json", data: list(phrases as Phrase[], over) }]);
  const first = phrase({ ...cell, line: "Pain, left knee" });

  test("refuses a name that isn't in the cast", () => {
    const stranger = { ...dose(), medication: "Madeupolol" };
    expect(() => load([{ ...first, expected: [stranger] }])).toThrow(/medication/);
  });

  test("names the file whose JSON is broken", () => {
    const folder = mkdtempSync(join(tmpdir(), "jot-lists-"));
    try {
      writeFileSync(join(folder, "broken.json"), "{");
      expect(() => loadLists(pathToFileURL(`${folder}/`))).toThrow(/^broken\.json: /);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  test("refuses a repeated id", () => {
    expect(() => load([first, { ...first, line: "cough" }])).toThrow(/used twice/);
  });

  test("refuses lines alike but for case, spaces and punctuation, except in known misreadings", () => {
    const alike = { ...first, id: "b", line: "pain left  knee." };
    expect(() => load([first, alike])).toThrow(/same line/);
    expect(load([first, alike], { kind: "known" })).toHaveLength(1);
    expect(() => load([first, { ...first, id: "b" }], { kind: "known" })).toThrow(/same line/);
  });
});
