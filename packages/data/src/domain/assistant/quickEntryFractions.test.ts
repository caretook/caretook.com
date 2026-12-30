import type { QuickEntryContext } from "../../db/schema/assistant/quickEntry";

import { describe, expect, test } from "vitest";
import { parseQuickEntry } from "../../db/schema/assistant/quickEntry";

// A dose's amount with a fraction in it: always read whole, or asked about, never as its first or last part.
// The group is made up.

const MET = "11111111-1111-4111-8111-111111111111";
const OMEGA = "22222222-2222-4222-8222-222222222222";
const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "2 tablets" },
    { id: OMEGA, name: "Omega 3", strength: null, dose: "1 capsule" },
  ],
  providers: [],
  passes: [],
};
const read = (line: string) => parseQuickEntry(line, context).parts.map((part) => part.readings[0]!);
/** The line's one dose: its amount and note. */
const dose = (line: string) => {
  const readings = read(line);
  expect(readings.map((reading) => reading.kind)).toEqual(["dose"]);
  const action = readings[0]!.actions[0]!;
  if (action.type !== "logDose") throw new Error("no dose");
  return [action.amount, action.note];
};

describe("an amount with a fraction, with its unit", () => {
  test.each([
    "1 1/2 tablets",
    "1½ tablets",
    "1 ½ tablets",
    "1-1/2 tablets",
    "1 and a half tablets",
    "1 and 1/2 tablets",
    "one and a half tablets",
    "one-and-a-half tablets",
    "1 & 1/2 tablets",
    "1 tablet and 1/2 tablet",
    "2 1/2 tablets",
    "two and a half tablets",
    "a tablet and a half",
    "2 tablets and a half",
    "1 full tablet and a half",
    "half a tablet",
    "a half tablet",
    "one half tablet",
    "¾ tablet",
    "1 3/4 tablets",
    "a quarter of a tablet",
    "three quarters of a tablet",
    ".5 tablet",
    "2 1/2 ml",
    "2 and a half ml",
    "1 1/2 puffs",
    "1½tsp",
    "una y media tabletas",
    "1 y media tabletas",
    "1 y 1/2 tabletas",
    "una tableta y media",
    "media tableta",
    "2 y medio ml",
    "1 1/2tablets",
    "2 1/2ml",
    "1 plus a half tablets",
    "un cuarto de tableta",
  ])("%s is kept whole, before the medication and after it", (amount) => {
    expect(dose(`gave metformin ${amount}`)).toEqual([amount, null]);
    expect(dose(`gave ${amount} of metformin at 8`)).toEqual([amount, null]);
  });

  test("a measure in words is written short, and a strength between is no amount", () => {
    expect(dose("gave metformin two and a half milliliters")).toEqual(["2.5 ml", null]);
    expect(dose("gave metformin 1 1/2 500 mg tablets")).toEqual(["1 1/2 tablets", null]);
  });
});

test.each([
  ["gave metformin 1 1/2", "1 1/2 tablets"],
  ["gave 1½ metformin", "1½ tablets"],
  ["gave one and a half of her metformin", "one and a half tablets"],
  ["metformin 1 and a half at 8", "1 and a half tablets"],
  ["gave metformin a half", "half a tablet"],
  ["gave metformin, one and a half", "one and a half tablets"],
  // The 3 is the medication's name.
  ["gave omega 3 1/2", "1/2 capsule"],
  ["gave metformin one and a half an hour ago", "one and a half tablets"],
  // What it was for is no score.
  ["gave metformin about 1 1/2 tablets", "1 1/2 tablets", "about"],
])("a count beside the medication takes the usual dose's unit: %s", (line, amount, note?: string) => {
  expect(dose(line)).toEqual([amount, note ?? null]);
});

test.each([
  "gave metformin 1 to 2 tablets",
  "gave metformin 1/2 to 1 tablet",
  "gave metformin 1-2 tablets",
  "gave metformin 2 or 3",
  "gave metformin 1,5 tablets",
  "gave metformin 0,5ml",
  // A part of one left over, however it was said.
  "gave metformin 1 1/2 crushed",
  "gave metformin about 1-2",
  "gave metformin from 1 to 2 tablets",
  "gave metformin from 1-2",
  "gave metformin 1 and a half times the usual dose",
  "gave metformin 1 to 2 times the usual dose",
  "gave metformin 1 tablet and another half after she ate lunch",
  "gave metformin 1 tablet and another half of the metformin",
  "gave metformin 1 tablet and two more tablets at 9",
  "gave metformin 1 tablet, no make it 3",
  "gave metformin 1-2 an hour ago",
  "gave metformin 1 tablet and half crushed",
  "gave metformin 1 tablet, nurse gave half at 9",
  "gave metformin 1 tablet at 8 and at bedtime half",
  "gave metformin 1 1/2 a day",
  "gave metformin one and a half crushed",
  "gave metformin 1 and a half a day",
  "gave between 1 and 2 metformin with food",
  "gave metformin 1 tablet and another half an hour ago",
  "gave metformin 1 tablet plus another half an hour ago",
  "gave metformin 1 tablet and later a half crushed",
  "gave metformin 1 1/2 the usual",
  "gave metformin 1 1/2 hours ago",
  "gave metformin 1-1½ tablets",
  "gave 1-2 metformin",
  "gave 1/2-1 metformin",
  "gave metformin 1-2 crushed",
  "gave metformin 1/2-1 crushed",
  "gave metformin 1 tablet and one more half at 9 this morning with her breakfast",
  "gave metformin 1 tablet and then another half a tablet about an hour after that",
  "gave metformin 1 tablet and another half for the pain",
  // An hour and half a tablet, or eight and a half.
  "gave metformin around 8 1/2 tablet",
  "gave metformin by 9 1/2 tablet",
  "gave metformin 1 1/2 mixed in applesauce",
  "gave metformin 1 1/2 late",
  "gave metformin 1 1/2 a quarter past 8",
  "gave metformin 1/2 or 1 tablet",
  "gave metformin half or 1 tablet",
  "gave metformin 1 1/2 or 2 tablets",
  "gave metformin 2 1/2 or 3 units",
  "gave metformin a half to one",
  "gave metformin between 1 and 2",
  "gave metformin 1-2tablets",
  "gave metformin 5-10ml",
  "gave metformin 1/2-1 tablet",
  "gave metformin 1 1/2-2 tablets",
  "gave metformin 1 maybe 2 tablets",
  "gave metformin 1 tablet and one more half",
  "gave metformin 1 tablet and a half later",
  "gave metformin 1 tablet and later a half",
  "gave metformin 1 whole and a half tablet",
  "gave metformin one tablet and another half",
  "gave metformin one tablet then another half tablet",
  "gave metformin 1 tablet at 8 and a half tablet at 9",
  "gave metformin 1–2 tablets",
  "gave metformin between 1 and 2 tablets",
  "gave metformin seven or eight units",
  "gave metformin eight to 10 units",
  "gave metformin 1 tablet and 1/2 ml",
  "gave metformin 2 tablets, half tablet",
  "gave metformin 1 tablet mas un cuarto",
])("an amount that can't be told is asked for, never filled: %s", (line) => {
  const [first] = read(line);
  expect(first).toMatchObject({ kind: "dose", asksAmount: true, actions: [{ amount: null }] });
  expect(first!.warnings.some((warning) => warning.blocking)).toBe(true);
});

test.each([
  // A strength beside a count, another thing's half, and another line's.
  ["gave 2 tablets metformin 500 mg", "2 tablets"],
  ["gave metformin 1 tablet and half an hour later bp 120/80", "1 tablet"],
  ["gave metformin 1 tablet and a half cup of juice", "1 tablet"],
  ["gave metformin 1 tablet, half her lunch", "1 tablet"],
  ["gave metformin 1 tablet with half a glass of water", "1 tablet"],
  ["gave metformin 2 tablets pain 4/5", "2 tablets"],
  ["gave metformin 1 tablet a quarter after 8", "1 tablet"],
  ["gave metformin 1 3 times today", "1 tablet"],
  ["gave metformin 1 tablet with 8 oz of water", "1 tablet"],
  ["gave metformin with 240 ml of water", "2 tablets"],
  ["gave 1 metformin with 240 ml of water", "1 tablet"],
  ["gave metformin 1 tablet with 100 ml water", "1 tablet"],
  ["gave metformin 1 tablet with 2 tbsp applesauce", "1 tablet"],
  ["gave metformin 1 tablet with 1 cracker", "1 tablet"],
  ["gave metformin 1 tablet at 830", "1 tablet"],
  ["gave metformin 1 tablet at 8.30", "1 tablet"],
  ["gave metformin 1 tablet at 7 not 8", "1 tablet"],
  ["gave metformin 1 tablet for pain 4", "1 tablet"],
  ["gave metformin 1 tablet dose 2 of 3 today", "1 tablet"],
  ["gave metformin 1 tablet 3 refills left", "1 tablet"],
  ["gave metformin 1 tablet with her 2 grandkids here", "1 tablet"],
  ["gave metformin 1 tablet while on the 7-3 shift", "1 tablet"],
  ["gave metformin between 8 and 10", "2 tablets"],
  ["gave metformin 3 instead of 2", "3 tablets"],
  ["gave metformin 2 tablets for pain 4/5", "2 tablets"],
  ["gave metformin 1 tablet at 8 half an hour before dinner", "1 tablet"],
  ["gave metformin 1 tablet with another half glass of water", "1 tablet"],
  ["gave metformin 1 tablet, n: half a tablet fell on the floor", "1 tablet"],
  ["gave metformin 1 tablet and walked 1/2 mile", "1 tablet"],
  ["gave metformin 1 tablet, 1/2 done with laundry", "1 tablet"],
  ["gave metformin between 8 and 9 tonight", "2 tablets"],
  ["gave metformin 1 tablet 1-2 hours ago", "1 tablet"],
  ["gave 1 tablet of metformin between 8 and 9", "1 tablet"],
  ["gave metformin 1 tablet but she ate half", "1 tablet"],
  // A clock time's quarter: the usual dose.
  ["gave metformin a quarter after 8", "2 tablets"],
])("an amount beside something else's number stays its own: %s", (line, amount) => {
  const [first] = read(line);
  expect(first).toMatchObject({ kind: "dose", actions: [{ amount }] });
  expect(first!.asksAmount).toBeUndefined();
});

test.each(["1½ tablets", "1 1/2 tablets", "one and a half tablets", "a tablet and a half", "2½ ml"])(
  "what a dose was for is no score: for pain %s",
  (amount) => {
    expect(dose(`gave metformin for pain ${amount}`)[0]).toBe(amount);
  },
);

test.each([
  "bad headache, one and a half tablets of metformin",
  "she had a headache so I gave her one and a half tablet of metformin",
  "gave metformin with food since she had pain 1 1/2 tablets",
  "pain, gave one and a half tablet of metformin",
])("a count after a symptom is the dose's: %s", (line) => {
  const amounts = read(line).flatMap((r) => r.actions.map((a) => (a.type === "logDose" ? a.amount : null)));
  expect(amounts.some((amount) => /^(?:one and a half|1 1\/2) tablets?$/.test(amount ?? ""))).toBe(true);
});

test("a half asked about stays in the note the line may be instead", () => {
  const { readings } = parseQuickEntry("gave metformin 1 tablet and another half", context).parts[0]!;
  const note = readings.find((reading) => reading.kind === "note")!.actions[0];
  expect(JSON.stringify(note)).toContain("another half");
});

test("a half of her lunch is no part of the dose", () => {
  expect(read("gave metformin 1 tablet and a half of her lunch")[0]).toMatchObject({
    kind: "dose",
    actions: [{ amount: "1 tablet" }],
  });
});

describe("a number that is something else's is no part of the amount", () => {
  const logged = (line: string) =>
    read(line).map((reading) => {
      const action = reading.actions[0]!;
      return action.type === "logDose"
        ? [action.medicationId, action.amount, action.occurredAt]
        : action.type === "logSymptom"
          ? action.severity
          : action.type;
    });
  const EIGHT = "2026-11-20T04:00:00.000Z";
  const NOW = "2026-11-20T06:30:00.000Z";

  test("a clock hour", () => {
    expect(logged("gave metformin at 8 1/2 tablet")).toEqual([[MET, "1/2 tablet", EIGHT]]);
    for (const lead of ["at around", "at about", "at"])
      expect(logged(`gave metformin ${lead} 8 1/2 tablet`)).toEqual([[MET, "1/2 tablet", EIGHT]]);
    expect(logged("half past 8 1/2 tablet of metformin")).toEqual([
      [MET, "1/2 tablet", "2026-11-20T04:30:00.000Z"],
    ]);
    expect(logged("gave metformin at 8 and a half capsule of omega 3")).toEqual([
      [MET, "2 tablets", EIGHT],
      [OMEGA, "a half capsule", expect.any(String)],
    ]);
  });

  test("a symptom's score", () => {
    expect(logged("pain 5 and a half tablet of metformin")).toEqual([5, [MET, "a half tablet", NOW]]);
    for (const score of ["pain 6 out of 10", "pain was 6 out of 10", "pain score 6", "pain in her knee 6"])
      expect(logged(`${score} and a half tablet of metformin`)).toEqual([6, [MET, "a half tablet", NOW]]);
    expect(logged("headache 6 and 1/2 metformin")).toEqual([6, [MET, "1/2 tablet", NOW]]);
  });

  test("the medication's name or strength, but not a small strength before a fraction and its unit", () => {
    expect(logged("gave omega 3 1/2 capsule")).toEqual([[OMEGA, "1/2 capsule", NOW]]);
    const strong = (strength: string, line: string) => {
      const medications = [{ id: MET, name: "Metformin", strength, dose: "1 tablet" }];
      const action = parseQuickEntry(line, { ...context, medications }).parts[0]!.readings[0]!.actions[0]!;
      return action.type === "logDose" ? action.amount : action.type;
    };
    expect(strong("10 mg", "gave metformin 10 1/2 tablet")).toBe("1/2 tablet");
    expect(strong("1 mg", "gave metformin 1 1/2 tablets")).toBe("1 1/2 tablets");
  });
});

test("a half of another medication is that one's", () => {
  const amounts = read("gave metformin 1 tablet and a half tablet of omega 3").map(
    (reading) => reading.actions[0],
  );
  expect(amounts).toMatchObject([
    { medicationId: MET, amount: "1 tablet" },
    { medicationId: OMEGA, amount: "a half tablet" },
  ]);
});

test("a reading typed with a half is one reading, and no dose", () => {
  expect(read("weight 172 and a half").map((reading) => reading.kind)).toEqual(["vital"]);
});

describe("a second medication beside a dose", () => {
  const both = {
    ...context,
    medications: [
      ...context.medications,
      { ...context.medications[0]!, id: "LIS2", name: "Lisinopril", dose: "1 tablet" },
    ],
  };
  const amounts = (line: string) =>
    parseQuickEntry(line, both).parts.flatMap((part) =>
      part.readings[0]!.actions.map((action) =>
        action.type === "logDose" ? [action.medicationId, action.amount] : null,
      ),
    );

  test.each([
    // Saved on another medication before: which one it was for is asked.
    "gave metformin after her lisinopril",
  ])("asks, saying which is not logged: %s", (line) => {
    const { readings } = parseQuickEntry(line, both).parts[0]!;
    expect(readings[0]).toMatchObject({ kind: "dose", asksAmount: true, actions: [{ amount: null }] });
    expect(readings[0]!.warnings.some((warning) => warning.blocking)).toBe(true);
  });

  test.each([
    ["gave metformin 1 1/2 tablets plus lisinopril", "1 1/2 tablets", "1 tablet"],
    ["gave metformin 1 tablet with 2 lisinopril", "1 tablet", "2 tablets"],
    ["gave 1 metformin y 2 lisinopril", "1 tablet", "2 tablets"],
  ])("is a dose of its own past plus, with or y: %s", (line, first, second) => {
    expect(amounts(line)).toEqual([
      [context.medications[0]!.id, first],
      ["LIS2", second],
    ]);
  });

  test("each keeps its own amount", () => {
    expect(amounts("gave metformin 1 and 1/2 and lisinopril 1 tablet")).toEqual([
      [context.medications[0]!.id, "1 and 1/2 tablets"],
      ["LIS2", "1 tablet"],
    ]);
    expect(amounts("gave metformin 2 and a half tablet of lisinopril")).toEqual([
      [context.medications[0]!.id, "2 tablets"],
      ["LIS2", "a half tablet"],
    ]);
  });
});

test("a later half's other words stay with the dose", () => {
  const { readings } = parseQuickEntry(
    "gave metformin 1 tablet, another half because pain got worse",
    context,
  ).parts[0]!;
  const notes = readings.filter((r) => r.kind === "dose").map((r) => r.actions[0]);
  // Asked, then the amount said and the usual one to pick.
  expect(notes).toHaveLength(3);
  for (const note of notes) expect(note).toMatchObject({ note: "another half because pain got worse" });
});

test("a drink or a form word is no other medication", () => {
  const medications = [
    ...context.medications,
    ...["Milk of Magnesia", "Cough syrup"].map((name, i) => ({
      ...context.medications[0]!,
      id: `other-${i}`,
      name,
    })),
  ];
  const asks = (line: string) =>
    parseQuickEntry(line, { ...context, medications }).parts[0]!.readings[0]!.asksAmount;
  expect(asks("gave metformin 1 tablet with milk")).toBeUndefined();
  expect(asks("gave metformin syrup")).toBeUndefined();
  expect(asks("gave metformin 1 tablet with milk of magnesia")).toBe(true);
});
