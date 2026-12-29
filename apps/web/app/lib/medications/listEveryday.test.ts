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

// One plain case for each major path of a medicine list that only the full set (`*.sweep.test.ts`,
// `pnpm scan:sweep`) else proves: what opens ticked, what holds a row, what is asked, and whose the list is.
// Read with the names the app has. Every page is made up. docs/domain/scan.md says who runs which.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const lists = {
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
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
/** The rows that open ticked. */
const sure = (...pages: string[][]) =>
  read(today, ...pages)
    .filter(({ doubt }) => !doubt)
    .map(nameOf);
/** The rows a "No" to the list's question would tick, beside those that open ticked. */
const byNo = (rows: Rows) =>
  rows.filter(({ doubt, why }) => !doubt || (doubt === "page" && why?.kind === "ask")).map(nameOf);

const LIST = [
  "Lisinopril 10 mg - 1 tablet daily",
  "Atorvastatin 20 mg - 1 tablet at bedtime",
  "Metformin 500 mg - 1 tablet twice daily",
];
const ALL = ["Lisinopril", "Atorvastatin", "Metformin"];

describe("what opens ticked on a list", () => {
  it("is every row read whole under a plain heading, beside an allergy to none of them", () => {
    expect(sure(["Current medications", ...LIST, "Allergies: Penicillin (hives)"])).toEqual(ALL);
  });

  it("is none under a heading that says they are not to be taken", () => {
    expect(sure(["Medications to avoid", ...LIST])).toEqual([]);
  });

  it.each([
    ["its own words say no", "Atorvastatin 20 mg - 1 tablet at bedtime - NO", []],
    ["it says two strengths", "Atorvastatin 40 mg 20 mg - 1 tablet at bedtime", []],
    ["an allergy names it", LIST[1]!, ["Allergies: atorvastatin (rash)"]],
    ["a sentence says it was replaced", LIST[1]!, ["Now on rosuvastatin in place of the atorvastatin"]],
  ])("is not a row where %s", (_, line, under) => {
    expect(sure([LIST[0]!, line, LIST[2]!, ...under])).not.toContain("Atorvastatin");
  });

  it("is no medicine whose directions the page's end cut off", () => {
    const first = [LIST[2]!, "Prednisone 10 mg tablet", "Take 1 tablet by mouth daily until all"];
    expect(sure([...first, "Page 1 of 2"], ["Follow-up on 1/5/2027", LIST[0]!])).not.toContain("Prednisone");
  });

  it("is none of two pages, the second headed as thrown away", () => {
    expect(sure(["Current medications", LIST[0]!], ["Throw away", LIST[1]!])).toEqual([]);
  });
});

describe("the list's one question", () => {
  const OVER = ["Cedar Hollow Family Practice", "Ask Noor about the parking pass"];

  it("shows the lines nothing read, ticks nothing till it is answered, and a No ticks every row", () => {
    const rows = read(asking, [...OVER, ...LIST]);
    expect(rows.every(({ doubt }) => doubt)).toBe(true);
    expect(rows.find(({ why }) => why?.kind === "ask")?.why?.lines).toEqual(OVER);
    expect(byNo(rows)).toEqual(ALL);
  });

  it("isn't asked where a line says a change itself", () => {
    const rows = read(asking, [...LIST.slice(0, 2), "The doctor cancelled the bottom one", LIST[2]!]);
    expect(rows.some(({ why }) => why?.kind === "ask")).toBe(false);
    expect(byNo(rows)).toEqual([]);
  });

  it.each(["My husband's medicines", "For: Ngozi Placeholder"])(
    "never ticks a second person's medicines by a No: %s",
    (line) => {
      const rows = read(asking, ["My Medicines", LIST[0]!, line, ...LIST.slice(1)]);
      expect(rows.map(nameOf)).toEqual(ALL);
      expect(byNo(rows)).toEqual([]);
      expect(rows.every(({ why }) => why?.lines.includes(line))).toBe(true);
    },
  );
});
