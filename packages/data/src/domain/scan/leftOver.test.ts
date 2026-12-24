import { describe, expect, it } from "vitest";
import { foldSearchText } from "../search/search";
import { CORPUS } from "./corpus.fixture";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS } from "./pages.fixture";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});
/** A word no list holds and no rule knows. */
const NONSENSE = "zqxvkt";

/**
 * The slots the list itself sets apart as no part of how a medicine is taken, where a word is harmless: who
 * prescribed it, when it was started or filled, how many, its Rx number, its route, a brand after "known as".
 * Every one is named here, by its printed line and its row: a new one is a decision, never an accident.
 */
const APART = new Set([
  "11/15/2026 -> Omeprazole",
  "11/15/2026 -> Sertraline",
  "12/01/2026 -> Amlodipine",
  "12/01/2026 -> Levothyroxine",
  "30 -> Amlodipine",
  "30 -> Levothyroxine",
  "30 -> Omeprazole",
  "30 -> Sertraline",
  "Amlodipine	5 mg	1 tablet	daily	PO -> Amlodipine",
  "Commonly known as: Glucophage -> Metformin",
  "Commonly known as: Synthroid -> Levothyroxine",
  "Commonly known as: Zestril -> Lisinopril",
  "Gabapentin	300 mg	1 capsule	three times daily	PO -> Gabapentin",
  "Lark, M -> Amlodipine",
  "Lark, M -> Omeprazole",
  "Lark, M -> Sertraline",
  "Okafor, D -> Furosemide",
  "Prescribed by: Dev Okafor, NP -> Metoprolol succinate ER",
  "Prescribed by: Mira Lark, MD -> Gabapentin",
  "Prescribed by: Mira Lark, MD -> Lisinopril",
  "RX# 7001234 QTY 30 REFILLS 2 -> Lisinopril",
  "RX# 7001235 QTY 60 REFILLS 5 -> Metformin HCl",
  "RX# 7001236 QTY 30 REFILLS 0 -> Atorvastatin",
  "Sertraline	50 mg	1 tablet	every morning	PO -> Sertraline",
  "Started: 01/05/2026 -> Lisinopril",
  "Started: 02/11/2026 -> Metoprolol succinate ER",
  "Started: 06/30/2025 -> Gabapentin",
  "Started: 06/30/2025 -> Metformin",
]);

// Unknown means unsure: a word nobody understands, put at the end of any printed line of any page, may go
// into a value (where the person sees it) or leave its row in doubt. It never leaves a row sure without it,
// but in the slots above.
describe("a word no rule understands", () => {
  const sure: string[] = [];
  for (const page of CORPUS)
    page.lines.forEach((line, at) => {
      const lines = page.lines.map((one, i) =>
        i === at ? { ...one, text: `${one.text} ${NONSENSE}` } : one,
      );
      for (const { reading, source, doubt } of target.readRows({ lines, barcodes: [] })) {
        if (!foldSearchText(source ?? "").includes(NONSENSE) || doubt) continue;
        const took = Object.values(reading.values).some((value) =>
          foldSearchText(value ?? "").includes(NONSENSE),
        );
        if (!took && reading.values.name) sure.push(`${line.text} -> ${reading.values.name}`);
      }
    });

  it("leaves no row sure, on any line of any page of the corpus", () => {
    expect(sure.filter((one) => !APART.has(one))).toEqual([]);
  });

  it("names no slot as set apart that isn't", () => {
    expect([...APART].filter((one) => !sure.includes(one))).toEqual([]);
  });
});
