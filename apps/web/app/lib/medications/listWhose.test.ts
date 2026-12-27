import {
  genericOfDrug,
  matchDrug,
  medicationListTarget,
  nearDrug,
  nearestDrugs,
} from "@caretook/data/domain";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listedNames, nameLists } from "./drugNames";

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
  ])("still asks of %j, which says whose no medicine is", (line) => {
    const rows = read(asking, ["My medicines", ...MINE, ...THEIRS, line]);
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

describe("a line that names the brand a medicine is the generic of", () => {
  const LISINOPRIL = "Lisinopril 10 mg - 1 tablet daily";
  const ATORVASTATIN = "Atorvastatin 20 mg - 1 tablet at bedtime";

  it.each([
    [[ATORVASTATIN, "Generic for Lipitor"]],
    [[ATORVASTATIN, "Generic for: LIPITOR"]],
    [[ATORVASTATIN, "(generic for Lipitor)"]],
    [["Atorvastatin 20 mg tablet", "Generic for Lipitor", "Take 1 tablet at bedtime"]],
    [["Atorvastatin 20 mg tablet", "Take 1 tablet at bedtime", "Generic for Lipitor"]],
    [["Atorvastatin 20 mg (generic for Lipitor) - 1 tablet at bedtime"]],
    [["Metoprolol succinate ER 25 mg - 1 tablet daily", "Generic for Toprol XL"]],
    [["Losartan 50 mg - 1 tablet daily", "Generic for Cozaar"]],
  ])("holds nothing and adds no medicine: %j", (entry) => {
    for (const target of [today, asking]) {
      const rows = read(target, [...entry, LISINOPRIL]);
      expect(rows).toHaveLength(2);
      expect(rows.map(({ doubt }) => doubt)).toEqual([undefined, undefined]);
      expect(rows[0]!.reading.values.directions).toBeTruthy();
    }
  });

  // Another medicine's brand, salt or release, half of a combination, more words, or no line of that medicine's.
  it.each([
    [[ATORVASTATIN, "Generic for Zocor"]],
    // A brand in one release or salt whose name doesn't say so.
    [["Oxycodone 5 mg tablet", "Take 1 tablet twice daily", "Generic for OxyContin"]],
    [["Morphine 15 mg (generic for MS Contin) - 1 tablet twice daily"]],
    [["Methylphenidate 10 mg - 1 tablet daily", "Generic for Concerta"]],
    [["Metoprolol tartrate 25 mg - 1 tablet twice daily", "Generic for Toprol"]],
    [["Lithium 300 mg - 1 tablet twice daily", "Generic for Lithobid"]],
    [["Tacrolimus 1 mg - 1 capsule daily", "Generic for Envarsus"]],
    [["Diclofenac sodium 50 mg - 1 tablet twice daily", "Generic for Cataflam"]],
    [["Cyclosporine 100 mg - 1 capsule daily", "Generic for Neoral"]],
    [["Oxycodone-acetaminophen 5-325 mg - 1 tablet every 6 hours as needed", "Generic for Percocet"]],
    [["Metoprolol tartrate 25 mg - 1 tablet twice daily", "Generic for Toprol XL"]],
    [["Metoprolol 25 mg - 1 tablet twice daily", "Generic for Toprol XL"]],
    [["Lisinopril-hydrochlorothiazide 20-12.5 mg - 1 tablet daily", "Generic for Zestril"]],
    [["Metformin 500 mg - 1 tablet twice daily", "Generic for Glucophage XR"]],
    [["Bupropion XL 150 mg - 1 tablet daily", "Generic for Wellbutrin SR"]],
    [[ATORVASTATIN, "Generic for Lipitor stopped in May"]],
    [[ATORVASTATIN, "No generic for Lipitor"]],
    [[ATORVASTATIN, "Generic for Lipitor 40 mg"]],
  ])("still waits: %j", (entry) => {
    for (const target of [today, asking])
      expect(read(target, [...entry, LISINOPRIL])[0]!.doubt).toBe("unsure");
  });

  it.each(["stopped", "discontinued", "not taking"])("leaves %j under it to its own medicine", (word) => {
    for (const target of [today, asking]) {
      const rows = read(target, [ATORVASTATIN, "Generic for Lipitor", word, LISINOPRIL]);
      expect(rows.find((row) => nameOf(row) === "Atorvastatin")!.doubt).toBe("stopped");
      expect(rows.find((row) => nameOf(row) === "Lisinopril")!.doubt).not.toBe("stopped");
    }
  });

  it("is not carried to a medicine further up", () => {
    const rows = read(asking, [ATORVASTATIN, LISINOPRIL, "Generic for Lipitor"]);
    expect(rows[1]!.doubt).toBe("unsure");
  });
});
