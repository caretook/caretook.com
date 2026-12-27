import {
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { reviewRows, tickUpdate, updateHeldBy } from "../scan/reviewRows";
import { listedNames, nameLists } from "./drugNames";
import { sameMedication } from "./scannedMedications";

// Whose the medicines on a list are, and a medicine the list itself says was stopped. Another person's rows never
// tick by a "No" to the list's question. Read with the names the app has. Every page is made up.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const lists = {
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-26T18:00:00Z"),
};
const today = medicationListTarget(lists);
const asking = medicationListTarget({ ...lists, ask: true });
/** Each entry a page's lines. */
const read = (target: typeof asking, ...pages: string[][]) =>
  target.readRows({
    lines: pages.flatMap((lines, page) => lines.map((text) => ({ text, page }))),
    barcodes: [],
  });
type Rows = ReturnType<typeof read>;
const nameOf = ({ reading }: Rows[number]) => reading.values.name ?? reading.values.nameRead;
/** The rows ticked at open, and those a "No" to the question would tick. */
const ticked = (rows: Rows) =>
  rows.filter(({ doubt, why }) => !doubt || (doubt === "page" && why?.kind === "ask")).map(nameOf);

const MINE = [
  "Losartan 50 mg",
  "Take 1 tablet by mouth once daily",
  "Omeprazole 20 mg",
  "Take 1 capsule by mouth before breakfast",
];
const THEIRS = [
  "Warfarin 5 mg",
  "Take 1 tablet by mouth every evening",
  "Digoxin 0.125 mg",
  "Take 1 tablet by mouth once daily",
];
const ALL = ["Losartan", "Omeprazole", "Warfarin", "Digoxin"];

describe("a second person's medicines on one list", () => {
  it.each([
    "My husband's medicines",
    "The next medicines are for my sister.",
    "For Dad",
    "Dad's:",
    "These are my wife's",
    "My sister",
    "Medicines for my daughter",
    "My neighbor's pills",
    "The ones below belong to my brother",
    "Las medicinas de mi esposo",
    "My husband's medicines, not child under 12",
    "Medicines for my child under 12",
    "Refills for Dad's pills below",
    "Refills for Mom pills",
    "Copy for my husband's medicines",
    "Reminder for my husband: his pills",
    "Los siguientes son para mi hermana",
    "Para mi mamá",
    "for: mom",
    "for: my son",
    "para: mi esposa",
    "for my dad",
    "wife",
    "My parents' medicines",
    "My kids' medicines",
    "My children's medicines",
    "My twins' medicines",
    "My grandparents' medicines",
    "My children",
    "For my children",
    "Medicinas de mis padres",
    "Para mis hijos",
    "Las pastillas de los abuelos",
    "My husband takes these",
    "My husband's medicines, not safe for children",
    "My husband's pills - not for kids",
    "Dad's medicines (not for children)",
    "My grandchildren's medicines",
    "My grandkids' medicines",
    "For my grandchildren",
    "My stepchildren's medicines",
    "My siblings' medicines",
    "My mother in law's medicines",
    "My mother-in-law's medicines",
    "My in-laws' medicines",
    "My great-aunt's medicines",
    "My ex-husband's pills",
    "My ex's medicines",
    "My folks' medicines",
    "My fiancé's medicines",
    "Baby's vitamins",
    "Kids vitamins",
    "Mi hermana toma estas",
  ])("ticks none by a No after %j, and shows the line", (line) => {
    for (const title of [["My Medicines"], []]) {
      const rows = read(asking, [...title, ...MINE, line, ...THEIRS]);
      expect(rows.map(nameOf)).toEqual(ALL);
      expect(ticked(rows)).toEqual([]);
      expect(rows.every(({ why }) => why?.lines.includes(line))).toBe(true);
    }
  });

  it("ticks none where the list turns back to the writer's own", () => {
    expect(ticked(read(asking, ["My husband's medicines", ...MINE, "My medicines", ...THEIRS]))).toEqual([]);
  });

  it.each([
    ...["Their meds:", "Their medications", "His meds:", "Her medicines", "Their list", "Her pills"],
    ...["For him:", "For her", "Meds for them", "Las pastillas de él:", "Las medicinas de él", "LAS DE ÉL:"],
    ...["Para él:", "Pastillas de el", "Medicinas para ellos", "Las tabletas de él:", "Gotas para él:"],
    ...["Para él por la noche:", "Para él con comida:", "Pastillas de la noche de él:", "Estas son para él"],
    ...[
      "For him only",
      "For her only:",
      "These are for him",
      "Rx for him:",
      "His other meds:",
      "Her tablets:",
    ],
  ])("ticks none at open or by a No after %j", (line) => {
    for (const target of [today, asking])
      for (const title of [["My Medicines"], []]) {
        const rows = read(target, [...title, ...MINE, line, ...THEIRS]);
        expect(ticked(rows)).toEqual([]);
        expect(rows.every(({ why }) => why?.lines.includes(line))).toBe(true);
      }
  });

  it.each(["para dormir", "with food"])(
    "takes %j for how a medicine is taken, and no one's heading",
    (line) => {
      expect(ticked(read(today, [...MINE, line, ...THEIRS]))).toEqual(ALL);
    },
  );

  // Ella is a medicine's name too, and shows as a row.
  it("ticks none by a No after a heading of hers in Spanish", () => {
    for (const line of ["Las pastillas de ella:", "LAS DE ELLA:"])
      expect(ticked(read(asking, [...MINE, line, ...THEIRS]))).toEqual([]);
  });

  it.each([
    ["Mom's medications", "His medicines"],
    ["Dad's meds", "Her meds"],
    ["My husband's medications", "Her medicines"],
    ["Mom's medications", "Their medicines"],
  ])("ticks none where %j turns to %j", (title, line) => {
    for (const target of [today, asking])
      expect(ticked(read(target, [title, ...MINE, line, ...THEIRS]))).toEqual([]);
  });

  it("leaves a list that is all hers as it was, headed again on its second page", () => {
    expect(ticked(read(asking, ["Her medications", ...MINE], ["Her medications", ...THEIRS]))).toEqual(ALL);
    // A pharmacy's "your" says nothing new.
    expect(ticked(read(asking, [...MINE, "Your medications", ...THEIRS]))).toEqual(ALL);
  });

  it.each(["Mom's medications", "My medicines", "Medicinas de mi mamá"])(
    "leaves a list that is all one person's as it was, under %j",
    (title) => {
      expect(ticked(read(asking, [title, ...MINE, ...THEIRS]))).toEqual(ALL);
      expect(ticked(read(asking, [title, ...MINE], [title, ...THEIRS]))).toEqual(ALL);
    },
  );

  it.each([
    "Call my daughter with questions",
    "My daughter fills the box on Sunday",
    "Copy for my daughter",
    "Refills for wife to pick up",
    "Ask for my daughter",
    "For my daughter to pick up",
    "Folks over 65 should ask a pharmacist",
  ])("still asks of %j, which says whose no medicine is", (line) => {
    const rows = read(asking, ["My medicines", ...MINE, ...THEIRS, line]);
    expect(rows.map(({ why }) => why?.kind)).toEqual(ALL.map(() => "ask"));
  });
});

describe("'For:' on a line of its own among the medicines", () => {
  it.each([
    "For: John Example",
    "For: Ngozi Placeholder",
    "FOR: J. EXAMPLE",
    "Para: María Ejemplo",
    "For: Pat",
    "for: walter",
    "For: walter example",
    "For: mr. halloran",
    "Para: doña ana",
    "Para: Dolores",
    "For: Ed",
    "For: Al Long",
    "For: AL LONG",
    "for: ed",
    "For: J. L.",
  ])("ticks nothing for %j, whatever is answered, and shows the line", (line) => {
    for (const target of [today, asking])
      for (const pages of [[[...MINE, line, ...THEIRS]], [MINE, [line, ...THEIRS]]]) {
        const rows = read(target, ...pages);
        expect(rows.map(nameOf)).toEqual(ALL);
        expect(ticked(rows)).toEqual([]);
        expect(rows.every(({ why }) => why?.kind === "unread" && why.lines.includes(line))).toBe(true);
      }
  });

  it.each([
    "For: High Cholesterol",
    "For: Type 2 diabetes",
    "For: arthritis in both knees",
    "For: Dr. Example",
    "For: overactive bladder",
    "For: Restless Legs",
    "For: gout flares",
    "For: allergies",
    "Para: alergias",
    "For: High Triglycerides",
    "For: a reason nobody wrote down",
    "For: Graves disease",
    "For: Raynaud's",
    "For: allergic reactions",
    "For: severe allergic reaction",
    "For: ADD",
    "For: ED",
    "Para: la presión alta",
    "Para: dolor de cabeza",
  ])("says whose nothing is in %j", (line) => {
    expect(ticked(read(asking, [...MINE, line, ...THEIRS]))).toEqual(ALL);
  });

  it("holds nothing where the name stands over the first row, or no medicine follows", () => {
    for (const page of [
      ["Patient: John A Example DOB 1/1/1950", ...MINE, "For: John Example", ...THEIRS],
      [...MINE, ...THEIRS, "For: John Example"],
    ])
      expect(ticked(read(asking, page)).length).toBeGreaterThan(0);
  });

  it("still asks of a name with no 'For:'", () => {
    const rows = read(asking, [...MINE, "John Example", ...THEIRS]);
    expect(rows.map(({ why }) => why?.kind)).toEqual(ALL.map(() => "ask"));
  });
});

describe("a line that says the page is someone else's", () => {
  it.each([
    "Wrong patient",
    "WRONG LIST",
    "Not the right patient",
    "Another patient's list",
    "Wrong name: John Example",
    "From the other patient",
    "Otro paciente",
    "Not mine",
    "These are not for me",
    "Hers",
    "His",
    "These are not mine",
    "These aren't mine",
    "No es mi lista",
    "No es la mía",
    "No son mías",
  ])("ticks nothing for %j, whatever is answered", (line) => {
    for (const target of [today, asking])
      for (const pages of [
        [[...MINE, ...THEIRS], [line]],
        [MINE, [line, ...THEIRS]],
        [[line, ...MINE, ...THEIRS]],
        [[...MINE, "Appointments", line], THEIRS],
      ]) {
        const rows = read(target, ...pages);
        expect(rows.length).toBeGreaterThan(0);
        expect(ticked(rows)).toEqual([]);
        // And no aside to wave off.
        expect(rows.some(({ why }) => why?.kind === "aside" || why?.kind === "ask")).toBe(false);
      }
  });
});

describe("a caution not to share them", () => {
  const PLAIN = ["Losartan 50 mg - 1 tablet daily", "Metformin 500 mg - 1 tablet twice daily"];
  const CAUTIONS = [
    "Never give another person these medicines",
    "Not for another person",
    "Do not share these with another person",
    "No dar a otra persona",
  ];

  it.each(CAUTIONS.flatMap((line) => [true, false].map((ask) => ({ line, ask }))))(
    "$line holds nothing (the question on: $ask)",
    ({ line, ask }) => {
      const target = medicationListTarget(ask ? { ...lists, ask: true } : lists);
      for (const page of [
        ["My medicines", ...PLAIN, line],
        [line, ...PLAIN],
        [PLAIN[0]!, line, PLAIN[1]!],
      ])
        expect(read(target, page).map(({ doubt }) => doubt)).toEqual([undefined, undefined]);
    },
  );

  it.each([
    "Not mine, another person's",
    "Do not use, another patient's list",
    "For another person",
    "Not for him but another person",
    "Not for use different patient",
    "Not for your use another patient",
    "Do not give meds different patient list",
    "No dar otro paciente",
    "No dar es de otra persona",
  ])("%j still holds it", (line) => {
    const rows = read(asking, ["My medicines", ...MINE, ...THEIRS, line]);
    expect(ticked(rows)).toEqual([]);
    expect(rows.every(({ why }) => why?.kind === "unread")).toBe(true);
  });
});

describe("a medicine after the word that stops it", () => {
  it.each(["Stopped: Glipizide 5 mg", "Discontinued: Glipizide 5 mg", "Suspendido: Glipizide 5 mg"])(
    "reads %j as a stopped row, with what stands under it",
    (line) => {
      const rows = read(asking, [
        "Medication List",
        ...MINE,
        line,
        "Take 1 tablet by mouth before breakfast",
        ...THEIRS,
      ]);
      expect(rows.map(nameOf)).toEqual(["Losartan", "Omeprazole", "Glipizide", "Warfarin", "Digoxin"]);
      expect(rows[2]).toMatchObject({
        doubt: "stopped",
        reading: { values: { strength: "5 mg", directions: "Take 1 tablet by mouth before breakfast" } },
      });
      expect(ticked(rows)).toEqual([]);
    },
  );

  it.each(["Stopped: 3/4/2026", "Stopped: March 4, 2026"])("keeps %j the medicine's over it", (line) => {
    const rows = read(asking, [...MINE, line, ...THEIRS]);
    expect(rows.map(nameOf)).toEqual(ALL);
    expect(rows[1]!.doubt).toBe("stopped");
  });
});

describe("a medication the group has already, on a list held so", () => {
  const rules = { name: "name" as const, isHere: () => "here" as const, same: sameMedication };
  it.each([
    [[...MINE, "For: John Example", ...THEIRS]],
    [[...MINE, "My husband's medicines", ...THEIRS]],
    [[...MINE, "Wrong patient", ...THEIRS]],
  ])("is no more ticked as an update than as a new row: %j", (page) => {
    const rows = reviewRows(read(asking, page), rules);
    for (const row of rows) {
      expect(row.ticked).toBe(false);
      expect(updateHeldBy(row, rules, ["strength", "directions"])).not.toBeNull();
      const tried = tickUpdate(rows, row.id, rules, ["strength", "directions"], "");
      expect(tried.find(({ id }) => id === row.id)!.ticked).toBe(false);
    }
  });
});
