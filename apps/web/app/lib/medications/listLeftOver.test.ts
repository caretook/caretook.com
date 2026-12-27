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

// A row is sure only when it says one strength, and every word and number of its directions belongs to a known way
// of saying a dose. Read with the names the app has. Every page is made up.

const { names } = nameLists(
  listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")),
);
const read = (page: string[]) =>
  target.readRows({ lines: page.map((text) => ({ text, page: 0 })), barcodes: [] });
const target = medicationListTarget({
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
  nearName: (text: string) => nearDrug(text, names),
  passes: [],
  now: () => new Date("2026-12-26T18:00:00Z"),
});
/** The rows ticked at open, on a list with this line between two plain rows. */
const ticked = (line: string) =>
  target
    .readRows({
      lines: [
        "Losartan 50 mg",
        "Take 1 tablet by mouth once daily",
        line,
        "Warfarin 5 mg - Take 1 tablet every evening",
      ].map((text) => ({ text, page: 0 })),
      barcodes: [],
    })
    .filter(({ doubt }) => !doubt)
    .map(({ reading }) => reading.values.name);

describe("a line that says two strengths, or more than a dose", () => {
  it.each([
    "Levothyroxine 50 mcg 0.075 mg - 1 tablet daily",
    "Atorvastatin 20 mg/40 mg tablet - 1 tablet daily",
    "Lipitor 20 mg/40 mg tablet - 1 tablet daily",
    "Lisinopril 10 mg 20 mg - 1 tablet daily",
    "Atorvastatin 20 mg - Take 1 tablet at bedtime 6/1",
    "Metformin 500 mg - Take 1 tablet daily?",
    "Metformin 500 mg - 1 tablet daily 14",
    "Lantus 100 units/mL - 10 units at bedtime 14 units",
  ])("%j waits, and its neighbors don't", (line) => {
    expect(ticked(line)).toEqual(["Losartan", "Warfarin"]);
  });

  it.each([
    ["Metformin 500 mg - Take 1 tablet by mouth 2 (two) times daily.", "Metformin"],
    ["Symbicort 160/4.5 mcg inhaler - 2 puffs twice daily", "Symbicort"],
    ["Percocet 5-325 mg - 1 tablet every 6 hours as needed for pain", "Percocet"],
    ["Enoxaparin 40 mg/0.4 mL - Inject 40 mg under the skin daily", "Enoxaparin"],
    ["Levothyroxine 50 mcg - 1 tablet daily before breakfast", "Levothyroxine"],
  ])("%j is sure", (line, name) => {
    expect(ticked(line)).toEqual(["Losartan", name, "Warfarin"]);
  });

  it("a medicine's name with words that point holds the rows beside it", () => {
    expect(ticked("Tylenol for that instead")).toEqual([]);
  });
});

describe("ordinary ways to say how a medicine is taken", () => {
  it.each([
    "Furosemide 20 mg - 1 tablet Monday, Wednesday and Friday",
    "Gabapentin 300 mg - 1 in the morning and 2 at bedtime",
    "Gabapentin 100 mg - 1 capsule in the morning, 2 capsules at bedtime",
    "Lactulose 10 g/15 mL - take 15 mL in the morning and 30 mL at bedtime",
    "Amoxicillin 250 mg/5 mL - give 7.5 mL twice daily",
  ])("%j is sure", (line) => {
    expect(ticked(line)).toHaveLength(3);
  });

  it.each([
    "Gabapentin 100 mg - 1 capsule at bedtime and 2 capsules at bedtime",
    "Metformin 500 mg - 2 tablets daily, 1 tablet daily",
    "Gabapentin 100 mg - 2 capsules at bedtime, 1 capsule in the morning, 3 capsules at bedtime",
  ])("%j says two doses for one time, and waits", (line) => {
    expect(ticked(line)).toEqual(["Losartan", "Warfarin"]);
  });

  it("how often alone, on the line under each medicine, is its directions", () => {
    for (const page of [
      [
        "Losartan 50 mg",
        "once daily",
        "Metformin 500 mg",
        "twice daily with meals",
        "Trazodone 50 mg",
        "every night at bedtime",
      ],
      [
        "Losartán 50 mg",
        "una vez al día",
        "Metformina 500 mg",
        "dos veces al día",
        "Trazodona 50 mg",
        "al acostarse",
      ],
    ])
      expect(read(page).map(({ doubt, reading }) => [doubt, reading.values.directions])).toEqual(
        [page[1], page[3], page[5]].map((how) => [undefined, how]),
      );
  });

  it.each([
    [["Once daily", "Losartan 50 mg", "Twice daily", "Metformin 500 mg", "At bedtime", "Trazodone 50 mg"]],
    [["Losartan 50 mg", "Once daily", "Metformin 500 mg", "Twice daily", "Trazodone 50 mg"]],
    [["Losartan 50 mg", "Metformin 500 mg", "Once daily", "Trazodone 50 mg", "Twice daily"]],
    [["Losartan 50 mg", "At bedtime", "Trazodone 50 mg", "Metformin 500 mg"]],
    [["Losartan 50 mg", "once daily", "twice daily", "Metformin 500 mg", "twice daily"]],
  ])("may head the medicines under it, so all wait: %j", (page) => {
    expect(read(page).filter(({ doubt }) => !doubt)).toEqual([]);
  });
});

describe("how often alone under a medicine", () => {
  const under = (how: string) =>
    read(["Losartan 50 mg", "Once daily", "Metformin 500 mg", how, "Atorvastatin 20 mg", "At bedtime"]);

  it.each([
    "Nightly every morning",
    "Once daily twice a day",
    "Every morning at bedtime",
    "Twice daily at bedtime",
    "Weekly every morning",
    "At bedtime with breakfast",
    "Every 8 hours daily",
    "Dos veces al día al acostarse",
    "Cada mañana al acostarse",
    "Every other day nightly",
    "Once a week daily",
    "Once daily with each meal",
    "At bedtime with meals",
    "Every morning before each meal",
    "Al acostarse con las comidas",
    "Cada mañana con comidas",
  ])("%j says two things, so no row is sure", (how) => {
    expect(under(how).filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it.each([
    "BID",
    "TID",
    "QHS",
    "q8h",
    "2x daily",
    "1x/day",
    "QAM",
    "Once daily",
    "Twice daily with meals",
    "Every morning with breakfast",
    "Every morning and at bedtime",
    "In the morning and evening",
    "Once daily at bedtime",
    "Nightly at bedtime",
    "Every 6 hours as needed",
    "Weekly in the morning",
    "Una vez al día",
    "Cada noche",
    "Dos veces al día con comidas",
    "Every evening with dinner",
    "Once daily with meals",
    "Three times a day with each meal",
    "Every 4-6 hours as needed",
    "At bedtime with food",
    "Una vez al día con comidas",
  ])("%j says one, so its row is sure", (how) => {
    expect(under(how).map(({ doubt }) => !doubt)).toEqual([true, true, true]);
  });
});

describe("how often alone under a medicine that may say it itself", () => {
  it.each([
    "1 tablet every 4-6 hours",
    "1 capsule every eight hours",
    "1 tablet 2x/day",
    "1 tab/day",
    "3/day",
    "1-0-1",
    "BD",
    "en ayunas",
    "1 tableta todos los días",
    "1 tablet every two weeks",
    "1 tablet at 8am",
    "1 tablet b.i.d.",
    "1 tablet every so many hours",
  ])("%j keeps the line under it from every row", (how) => {
    const rows = read([
      "Losartan 50 mg - 1 tablet once daily",
      `Metformin 500 mg - ${how}`,
      "At bedtime",
      "Atorvastatin 20 mg - 1 tablet daily",
    ]);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it.each([
    [["Losartan 50 mg", "At bedtime", "Metformin 500 mg", "Take 1 tablet"]],
    [
      [
        "Losartan 50 mg",
        "Once daily",
        "Metformin 500 mg",
        "At bedtime -",
        "Trazodone 50 mg",
        "Every evening",
      ],
    ],
    [
      [
        "Losartan 50 mg - 1 tablet daily",
        "Metformin 500 mg",
        "At bedtime:",
        "Atorvastatin 20 mg - 1 tablet daily",
      ],
    ],
    [
      [
        "Losartan 50 mg - 1 tablet daily",
        "Metformin 500 mg",
        "AT BEDTIME",
        "Atorvastatin 20 mg - 1 tablet daily",
      ],
    ],
    [["Losartan 50 mg - 1 tablet for blood pressure BD", "At bedtime", "Metformin 500 mg", "Twice daily"]],
    [["Losartan 50 mg", "At bedtime", "Metformin 500 mg", "Take 1 tablet for morning sickness"]],
    [["Losartan 50 mg", "At bedtime", "Metformin 500 mg", "Take 1 tablet", "Do not take more than 2 a day"]],
    [["Losartan 50 mg", "At bedtime", "1 tablet twice a day", "Metformin 500 mg", "Twice daily"]],
    [["Losartan 50 mg - 1 tablet once daily", "Metformin twice daily 500 mg", "At bedtime"]],
    [
      [
        "Current medications",
        "Losartan 50 mg",
        "Once daily",
        "Metformin 500 mg",
        "New medications",
        "At bedtime",
        "Atorvastatin 20 mg",
        "Take 1 tablet daily",
      ],
    ],
  ])("one line of the page not surely understood, and none is given out: %j", (page) => {
    expect(read(page).filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it.each([
    [["LOSARTAN 50 MG", "ONCE DAILY", "METFORMIN 500 MG", "TWICE DAILY"]],
    [["Losartan 50 mg", "BID", "Metformin 500 mg", "Q8H"]],
  ])("capitals of a page printed in them, or of a short form, are no heading: %j", (page) => {
    expect(read(page).map(({ doubt }) => !doubt)).toEqual([true, true]);
  });

  it("a page's last line goes to the medicine over it only where the next page's first says when itself", () => {
    const pages = (...lines: string[][]) =>
      target.readRows({
        lines: lines.flatMap((on, page) => on.map((text) => ({ text, page }))),
        barcodes: [],
      });
    const first = ["Losartan 50 mg", "Once daily", "Metformin 500 mg", "At bedtime"];
    const sure = (rows: ReturnType<typeof pages>) => rows.filter(({ doubt }) => !doubt).length;
    expect(sure(pages(first, ["Trazodone 50 mg", "Atorvastatin 20 mg"]))).toBe(0);
    expect(sure(pages(first, ["Trazodone 50 mg", "Every evening"]))).toBe(3);
    expect(sure(pages(first, ["Trazodone 50 mg - 1 tablet every evening"]))).toBe(3);
    for (const foot of ["Questions? Call 555-555-0142", "* * *", "-----", "Medication list"])
      expect(sure(pages([...first, foot], ["Trazodone 50 mg", "Atorvastatin 20 mg"]))).toBe(0);
    // The page's own foot is no line between them.
    for (const foot of [
      "Page 1 of 2",
      "Page 1",
      "Printed by Sam Sample 12/20/2026",
      "Not for another person",
    ]) {
      expect(sure(pages([...first, foot], ["Trazodone 50 mg", "Atorvastatin 20 mg"]))).toBe(0);
      expect(sure(pages([...first, foot], ["Trazodone 50 mg", "Every evening"]))).toBe(3);
    }
  });

  it("each medicine's own line under it is its own, in two lists and with what it is for", () => {
    const rows = read([
      "Current medications",
      "Losartan 50 mg",
      "Once daily",
      "For blood pressure",
      "Metformin 500 mg tablet",
      "Twice daily",
      "New medications",
      "Atorvastatin 20 mg",
      "At bedtime",
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, true, true]);
  });
});

describe("doses and days are sure only when proved", () => {
  it.each([
    "Lantus 100 units/mL - 10 units at bedtime, 14 units at bedtime",
    "Insulin Lispro 100 units/mL - 5 units with breakfast, 8 units with breakfast",
    "Gabapentin 300 mg - 1 in the morning and 2 in the morning",
    "Gabapentin 300 mg - 1 tablet at bedtime and 2 at bedtime",
    "Albuterol 90 mcg - 1 puff at bedtime and 2 puffs at bedtime",
    "Gabapentin 300 mg - 1 tablet at bedtime and 2 capsules at bedtime",
    "Gabapentin 300 mg - one tablet at bedtime and two at bedtime",
    "Lantus 100 units/mL - 10 units daily, 14 units at bedtime",
    "Amoxicillin 250 mg/5 mL - take 5 mL of liquid daily, 10 mL of liquid daily",
    "Amoxicillin 250 mg - 1 capsule every 4 hours 6 hours",
    "Amoxicillin 250 mg - 1 capsule daily for 5 days for 10 days",
    "Metoprolol 25 mg - Take 1 tablet every day - 2 tablets every day",
    "Metoprolol 25 mg - Take 1 tablet a day 2 tablets a day",
    "Metoprolol 25 mg - Take 1 tablet for pain 2 tablets for pain daily",
    "Metoprolol 25 mg - Tomar 1 tableta al dia 2 tabletas al dia",
    "Insulin glargine 100 units/mL - 10 units every day - 14 units every day",
    "Metoprolol 25 mg - Take 1 tablet (2 tablets) daily",
    "Amoxicillin 250 mg/5 mL - Take 5 mL (10 mL) twice daily",
    "Amoxicillin 250 mg/5 mL - Take 1 teaspoon (10 mL) twice daily",
    "Insulin glargine 100 units/mL - 20 units (24 units) at bedtime",
    "Metoprolol 25 mg - Take a tablet in the morning and 2 tablets in the morning",
    "Metoprolol 25 mg - Take 1 tablet daily, seven tablets daily",
    "Metoprolol 25 mg - Take 1 tablet daily, a quarter tablet daily",
    "Insulin glargine 100 units/mL - 20 units every evening, 24 units nightly",
    "Insulin glargine 100 units/mL - 20 units at 8 pm and 24 units at 8 pm",
    "Metoprolol 25 mg - 1 tablet every morning and 2 tablets every evening twice daily",
    "Metoprolol 25 mg - 1 tablet daily x 2 tablets",
    "Warfarin 5 mg - 1 tablet seven days a week on Monday",
    "Alendronate 70 mg - 1 tablet two (2) times a week on Monday",
    "Insulin lispro 100 units/mL - 10 units in the morning and at bedtime and 14 units at bedtime",
    "Insulin NPH 100 units/mL - 20 units in the morning and 10 units in the evening at bedtime",
    "Metoprolol 25 mg - Take 1 tablet in the morning and 2 tablets at bedtime once daily",
    "Metoprolol 25 mg - Tomar 1 tableta (2 tabletas) al dia",
    "Metoprolol 25 mg - Tomar 1 tableta 2 tabletas al dia",
    "Metoprolol 25 mg - Take 1 tablet daily, 2 in the morning",
    "Metoprolol 25 mg - Take 1 tablet daily, under 2 tablets",
    "Metoprolol 25 mg - 1 tablet in the morning and 2 tablets at bedtime every 8 hours",
    "Insulin lispro 100 units/mL - 6 units with meals and 8 units with breakfast",
    "Insulin lispro 100 units/mL - 20 units every evening, 24 units nightly at 9 pm",
    "Albuterol 90 mcg - 1 puff (2 inhalations) twice daily",
    "Alendronate 70 mg - 1 tablet weekly Monday (Thursday)",
    "Alendronate 70 mg - 1 tablet daily (Monday)",
    "Tiotropium 18 mcg - Take 2 capsules from 1 capsule daily",
    "Lisinopril 5 mg 1 tablet daily tablet",
    "Metformin 500 mg 2 tablets with supper tablet",
    "Metoprolol 25 mg - Take 1 capsule after the first meal, 2 capsules after each meal",
    "Amoxicillin 250 mg/5 mL - Take 5 mL with 1 glass 10 mL milk daily",
    "Insulin lispro 100 units/mL - 6 units in the morning, 6 units in the evening and 4 units at night",
    "Metoprolol 25 mg - Take 1 tablet with supper, 2 tablets nightly",
    "Metoprolol 25 mg - Take 1 tablet in the evening and 2 tablets at 9 pm",
    "Metoprolol 25 mg - Take 2 tablets in the evening, 1 tablet at night",
    "Metoprolol 25 mg - Take 1 tablet up to 2 tablets daily",
    "Metoprolol 25 mg - Take 1 tablet daily, up to 3 tablets daily",
    "Methotrexate 2.5 mg - 1 tablet weekly Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet 3 times weekly Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet daily on Monday and Friday",
    "Methotrexate 2.5 mg - 1 tablet every other day Monday and Friday",
    "Methotrexate 2.5 mg - 1 tablet Monday and Friday, once a week",
    "Methotrexate 2.5 mg - 1 tablet daily, Monday",
    "Methotrexate 2.5 mg - 1 tablet daily on Monday",
    "Methotrexate 2.5 mg - 1 tablet Tuesday-Thursday",
  ])("%s waits for a look", (line) => {
    const rows = read([
      "Losartan 50 mg - 1 tablet once daily",
      line,
      "Atorvastatin 20 mg - 1 tablet every evening",
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, false, true]);
  });

  it.each([
    "Lantus 100 units/mL - 10 units in the morning and 14 units at bedtime",
    "Insulin Lispro 100 units/mL - 5 units with breakfast, 8 units with lunch and 6 units with dinner",
    "Gabapentin 300 mg - 1 in the morning and 2 at bedtime",
    "Gabapentin 300 mg - 1 capsule in the morning, 1 at noon and 2 at bedtime",
    "Albuterol 90 mcg - 2 puffs every 4 to 6 hours as needed",
    "Furosemide 40 mg - 2 tablets in the morning and 1 tablet in the afternoon",
    "Albuterol 90 mcg - 1-2 puffs every 4 hours as needed",
    "Oxycodone 5 mg - 1 or 2 tablets every 6 hours as needed, max 8 tablets a day",
    "Warfarin 5 mg - 1 1/2 tablets daily",
    "Metoprolol 25 mg - half a tablet twice daily",
    "Enoxaparin 40 mg/0.4 mL - Inject 0.4 mL (40 mg) daily",
    "Amoxicillin 250 mg - Take 1 capsule every 4 hours for 24 hours",
    "Digoxin 1/4 mg - 1 tablet daily",
    "Polyethylene glycol - Mix 17 grams in 4 ounces of liquid daily",
    "Insulin NPH 100 units/mL - Inject 20 units every AM and 10 units every PM",
    "Insulin lispro 100 units/mL - Inject 6 units in the AM and 8 units in the PM",
    "Insulin glargine 100 units/mL - 20 units at 8 am and 24 units at 8 pm",
    "Insulin lispro 100 units/mL - 6 units with breakfast & 8 units with dinner",
    "Alendronate 70 mg - Take 1 tablet once a week with 8 ounces of plain water",
    "Polyethylene glycol - Dissolve 1 packet in 8 ounces of cold water daily",
    "Amoxicillin 250 mg/5 mL - Take 5 mL (1 teaspoon) twice daily",
    "Alendronate 70 mg - 1 tablet every 7 days on Sunday",
    "Polyethylene glycol 17 g - Take 1 capful (17 g) daily with 8 oz water",
    "Insulin lispro 100 units/mL - 6 units with meals and 10 units at bedtime",
    "Insulin lispro 100 units/mL - Inject 6 units before breakfast and lunch and 8 units before dinner",
    "Insulin glargine 100 units/mL - Inject 24 units at bedtime and 20 units in the morning",
    "Warfarin 5 mg - Take 1 tablet every evening except Sunday",
    "Metoprolol 25 mg - Take 1 tablet with 1 full glass of water daily",
    "Metoprolol 25 mg - Take 1 tablet with 1 full glass (8 oz) of water daily",
    "Metoprolol 25 mg - Take 1 tablet and a half daily",
    "Calcitonin salmon 200 units - 1 spray in one nostril daily",
    "Latanoprost 0.005% - 1 drop in one eye at bedtime",
    "Loperamide 2 mg - 2 capsules after first loose stool, then 1 after each, max 8 a day",
    "Insulin lispro 100 units/mL - 10 units before the morning meal and 14 units before the evening meal",
    "Potassium chloride 20 mEq - Take 1 tablet daily with a full 8 oz glass of water",
    "Potassium chloride 20 mEq - Take 1 tablet daily with an 8 ounce glass of water",
    "Potassium chloride 20 mEq - Take 1 tablet daily with an 8-oz glass of water",
    "Potassium chloride 20 mEq - Take 1 tablet daily with 1 large glass of water",
    "Calcitonin salmon 200 units - 1 spray in 1 nostril once daily",
    "Latanoprost 0.005% - 1 drop in 1 eye at bedtime",
    "Ofloxacin 0.3% - 5 drops in 1 ear twice daily for 7 days",
    "Tiotropium 18 mcg - Inhale 2 puffs from 1 capsule once daily",
    "Metoprolol 25 mg - Take 1 tablet daily, swallow the whole tablet",
    "Metoprolol 25 mg - Take 1 tablet in the evening and 2 tablets at bedtime",
    "Metoprolol 25 mg - Take 1 tablet up to 3 times a day",
    "Metoprolol 25 mg - Take 1 tablet daily for up to 7 days",
    "Albuterol 90 mcg - Inhale up to 2 puffs twice daily",
    "Metoprolol 25 mg - Take 1 tablet every 6 hours, max 4 tablets a day",
    "Methotrexate 2.5 mg - 1 tablet weekly on Monday",
    "Alendronate 70 mg - 1 tablet once a week on Sunday",
    "Metformin 500 mg - 1 tablet twice weekly on Monday and Thursday",
    "Metformin 500 mg - 1 tablet on Monday, Wednesday and Friday",
    "Metformin 500 mg - 1 tablet daily, Monday-Friday",
    "Polyethylene glycol - Mix 17 grams in 8 ounces of water and drink daily",
  ])("%s is sure", (line) => {
    const rows = read([
      "Losartan 50 mg - 1 tablet once daily",
      line,
      "Atorvastatin 20 mg - 1 tablet every evening",
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, true, true]);
  });
});

describe("two known ways to say a dose that can't both be meant", () => {
  it.each([
    "Amoxicillin 250 mg/5 mL - take 5 mL at bedtime, 10 mL at bedtime",
    "Amoxicillin 250 mg/5 mL - take 5 mL daily, 10 mL daily",
    "Amoxicillin 250 mg/5 mL - take 5 mL or 10 mL daily",
    "Metformin 500 mg - 1 tablet daily, Monday Wednesday Friday",
    "Metformin 500 mg - 1 tablet weekly, Monday, Thursday",
    "Metformin 500 mg - 1 tablet once a day, Monday, Wednesday, Friday",
    "Metformin 500 mg - 1 tablet every other day, Monday, Wednesday",
    "Metformin 500 mg - 1 tablet 3 times weekly, Monday, Thursday",
    "Metformin 500 mg - 1 tablet daily, Monday-Wednesday-Friday",
    "Metformin 500 mg - 1 tablet 3 times weekly, Monday-Thursday",
    "Metformin 500 mg - 1 tablet weekly, Monday-Friday",
    "Metformin 500 mg - 1 tablet every other day, Monday-Friday",
    "Metformin 500 mg - 1 tablet 4 times weekly, Monday-Friday",
    "Metformin 500 mg - 1 tablet twice a day, 3 days a week, Monday-Friday",
    "Metformin 500 mg - 1 tablet every 48 hours, Monday-Friday",
    "Morphine 20 mg/mL - Take 0.5 mL to 0.25 mL by mouth every 4 hours",
  ])("%s waits for a look", (line) => {
    expect(ticked(line)).toEqual(["Losartan", "Warfarin"]);
  });

  it.each([
    "Oxycodone 5 mg - Take 1 tablet by mouth every 4 hours as needed for moderate pain (4-6).",
    "Hydrocodone-acetaminophen 5-325 mg - Take 1 tablet every 6 hours as needed for severe pain (7-10)",
    "Amoxicillin 250 mg/5 mL - take 5 mL every 8 hours, max 15 mL daily",
    "Alendronate 70 mg - 1 tablet weekly, Monday",
    "Metformin 500 mg - 1 tablet 5 times weekly, Monday-Friday",
    "Metformin 500 mg - 1 tablet 3 days a week, Monday, Wednesday, Friday",
    "Metformin 500 mg - 1 tablet 3 times weekly, Monday, Wednesday, Friday",
    "Morphine 20 mg/mL - Take 0.25 mL to 0.5 mL by mouth every 4 hours as needed for pain",
    "Lorazepam 2 mg/mL - Take 0.25 mL - 0.5 mL by mouth every 4 hours as needed",
    "Lorazepam 2 mg/mL - Take 0.5 mL (1 mg) to 1 mL (2 mg) every 4 hours as needed for anxiety",
    "Oxycodone 5 mg - Take 1 tablet by mouth every 4 hours as needed for pain 4-6",
  ])("%s says one thing", (line) => {
    expect(ticked(line)).toHaveLength(3);
  });

  it.each(["1 tablet", "1 tablet for sleep", "1 tablet for 10 days", "1 tablet, qty 30"])(
    "a time under a medicine is not its own where one below says only %j",
    (how) => {
      const rows = read([
        "Metformin 500 mg",
        "At bedtime",
        `Trazodone 50 mg - ${how}`,
        "Atorvastatin 20 mg - 1 tablet",
      ]);
      expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    },
  );
});

describe("doses and days in every way they are written", () => {
  const beside = (line: string) =>
    read(["Losartan 50 mg - 1 tablet daily", line, "Atorvastatin 20 mg - 1 tablet daily"]).map(
      ({ doubt }) => !doubt,
    );

  it.each([
    // Two doses for one time, the first with "a" and any form there is.
    "Testosterone 1.62% gel - Apply a pump daily, 2 pumps daily",
    "Enoxaparin 40 mg - Inject a syringe at bedtime and 2 syringes at bedtime",
    "Buprenorphine 8 mg - Take a film in the morning and 2 films in the morning",
    "Buprenorphine 8 mg - Take a strip daily, 2 strips daily",
    "Albuterol 2.5 mg - Inhale a neb at bedtime and 2 nebs at bedtime",
    "Rivastigmine 4.6 mg - Apply a new patch daily, 2 patches daily",
    "Metoprolol 25 mg - Take half a tablet daily, a whole tablet daily",
    "Metoprolol 25 mg - Take half a tablet daily, an extra tablet daily",
    "Amoxicillin 250 mg/5 mL - Take 5 mL (2 tablets) daily",
    // Days that aren't as many as the words say, however the words are written.
    "Methotrexate 2.5 mg - 1 tablet 1x/week Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet once/week on Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet 3 times/week, Monday and Friday",
    "Methotrexate 2.5 mg - 1 tablet 3 days/week Monday and Friday",
    "Methotrexate 2.5 mg - 1 tablet every seven days on Monday and Friday",
    "Methotrexate 2.5 mg - 1 tablet every three days on Monday and Friday",
    "Methotrexate 2.5 mg - 1 tablet every 24 hours on Monday",
    "Methotrexate 2.5 mg - 1 tablet every other week on Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet weekly, 2 times a week on Monday",
    "Trazodone 50 mg - Take 1 tablet at bedtime, another tablet at bedtime",
    "Methotrexate 2.5 mg - 1 tablet every two weeks on Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet una vez/semana lunes y jueves",
    "Methotrexate 2.5 mg - 1 tablet 1/week Monday and Thursday",
    "Trazodone 50 mg - Take 1 tablet at bedtime, a second tablet at bedtime",
    "Metoprolol 25 mg - 1 tablet daily, a second tablet daily",
    "Methotrexate 2.5 mg - Take 1 tablet by mouth two days of the week: Monday, Wednesday, Friday",
    "Methotrexate 2.5 mg - Take 1 tablet on 2 days of the week, Monday",
    "Methotrexate 2.5 mg - Take 1 tablet 3 days of the week (Monday, Friday)",
    "Methotrexate 2.5 mg - 1 tablet 2 days, Monday",
    "Methotrexate 2.5 mg - 1 tablet all week, Monday",
    "Methotrexate 2.5 mg - 1 tablet the whole week, Monday",
    "Methotrexate 2.5 mg - 1 tablet both days, Monday",
    "Methotrexate 2.5 mg - 1 tablet all days on Monday",
    "Methotrexate 2.5 mg - 1 tablet (two) times weekly on Monday",
    "Methotrexate 2.5 mg - 1 tablet two-times weekly on Monday",
    "Methotrexate 2.5 mg - 1 tablet three-times-weekly on Monday",
    "Metformin 500 mg - 1 tablet - 2 tablets at bedtime",
    "Metformin 500 mg - Take 2 tablets (5 mL) daily",
    "Metformin 500 mg - Take 5 mL (2 puffs) daily",
    "Methotrexate 2.5 mg - 1 tablet for 2 days of the week, Monday",
    "Methotrexate 2.5 mg - 1 tablet once daily on Monday and Thursday",
    "Trazodone 50 mg - 1 tablet at bedtime, another tablet at bedtime",
    "Fluticasone 50 mcg - 2 sprays (3 sprays in each nostril) daily",
    "Morphine 20 mg/mL - 5 mL - 50 mL daily",
    "Methotrexate 2.5 mg - 1 tablet 5 days a week except Friday",
  ])("%s waits", (line) => {
    expect(beside(line)).toEqual([true, false, true]);
  });

  // Short forms the page doesn't place hold more than their own row.
  it.each([
    "Methotrexate 2.5 mg - 1 tablet 1x/wk Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet q7d Monday and Thursday",
    "Losartan 50 mg - 1 tablet / 2 tablets at bedtime",
  ])("%s never ticks", (line) => {
    expect(beside(line)[1]).toBe(false);
  });

  it.each([
    "Methotrexate 2.5 mg - 1 tablet 2x/week Monday and Thursday",
    "Methotrexate 2.5 mg - 1 tablet every seven days on Monday",
    "Methotrexate 2.5 mg - 1 tablet every other week on Monday",
    "Methotrexate 2.5 mg - 1 tablet three times a week on Monday, Wednesday and Friday",
    "Methotrexate 2.5 mg - 1 tablet every Monday and every Thursday",
    "Enoxaparin 40 mg - Inject a syringe daily",
    "Enoxaparin 40 mg/0.4 mL - Inject 1 syringe (0.4 mL) daily",
    "Amoxicillin 250 mg/5 mL - Take 5 mL (250 mg) daily",
    "Metoprolol 25 mg - Tomar 0,25 tabletas al día",
    "Metoprolol 25 mg - Tomar 1,5 tabletas al día",
    "Amoxicillin 250 mg/5 mL - Give 5 mL twice daily with a syringe",
    "Metformin 500 mg - Take a tablet in the morning and a tablet in the evening",
    "Alendronate 70 mg - Take 1 tablet every Sunday with a full glass of water",
    "Methotrexate 2.5 mg - 1 tablet 1x/week on Monday",
    "Methotrexate 2.5 mg - 1 tablet once a week on Monday",
    "Methotrexate 2.5 mg - 1 tablet on Monday, Wednesday and Friday",
    "Methotrexate 2.5 mg - 1 tablet every Monday and Thursday",
    "Enoxaparin 40 mg - Inject 1 syringe at bedtime",
    "Amoxicillin 250 mg/5 mL - Give 5 mL with an oral syringe twice daily",
    "Testosterone 1.62% gel - Apply 2 pumps daily",
    "Potassium 20 mEq - Take 1 tablet daily with a glass of water",
    "Vitamin D 1000 units - Take a capsule daily",
    "Methotrexate 2.5 mg - Take 1 tablet by mouth once every Sunday",
    "Methotrexate 2.5 mg - Take 1 tablet once on Mondays",
    "Methotrexate 2.5 mg - Tomar 1 tableta una vez cada lunes",
    "Methotrexate 2.5 mg - Take 1 tablet on Monday/Wednesday/Friday",
    "Prednisolone 1% - 1 drop in each eye twice a week on Monday and Thursday",
    "Tiotropium 18 mcg - Inhale contents of 1 capsule (2 puffs) once daily",
    "Azithromycin 250 mg - Take 1 packet (2 tablets) daily",
    "Methylprednisolone 4 mg - Take 4 tablets (1 packet) daily",
    "Oxymetazoline 0.05% - 2 sprays (0.274 mL) in one nostril daily",
    "Vitamin D 1000 units - 1 capsule (1 mL) daily",
    "Alendronate 70 mg - Take 1 tablet every Sunday with a big glass of water",
    "Psyllium 500 mg - Take 1 capsule in a glass of apple juice daily",
    "Psyllium 500 mg - Take 1 capsule daily with a full glass of water",
    "Insulin Lispro 100 units/mL - Inject 10 units at bedtime with a new syringe",
    "Rivastigmine 4.6 mg - Apply 1 new patch daily",
    "Morphine 20 mg/mL - Take 0.25 mL - 0.5 mL every 4 hours as needed",
    "Metformin 500 mg - Take 1 to 2 tablets daily",
    "Metformin 500 mg - Take 1-2 tablets daily",
    "Doxycycline 100 mg - Take 1 tablet daily for 10 days",
    "Fluticasone 50 mcg - 2 sprays (1 spray in each nostril) daily",
    "Fluticasone 50 mcg - 2 sprays (1 in each nostril) daily",
    "Fluticasone 50 mcg - 1 spray in each nostril (2 sprays) daily",
    "Sumatriptan 50 mg - Take 1 tablet at onset of migraine, may take a second dose after 2 hours if needed",
    "Fluconazole 150 mg - Take 1 tablet once, may take a second dose in 72 hours",
    "Diclofenac 1% - Apply 2 g to each knee every Monday",
    "Testosterone 1.62% - Apply 1 pump to each shoulder Monday through Friday",
    "Methotrexate 2.5 mg - 1 tablet every Monday for up to 90 days",
    "Sumatriptan 50 mg - Take 1 tablet at onset of migraine, may take a second dose if needed",
    "Methotrexate 2.5 mg - 1 tablet one time every Sunday",
    "Methotrexate 2.5 mg - 1 tablet once every other Monday",
    "Psyllium 500 mg - Take 1 capsule in a glass of warm water daily",
    "Psyllium 500 mg - Take 1 capsule with 1 glass of orange juice daily",
    "Psyllium 500 mg - Take 1 capsule in 4 oz of orange juice daily",
    "Omeprazole 20 mg - Tomar 1 capsula con un vaso lleno de agua al día",
    "Omeprazole 20 mg - Take 1 capsule daily with a teaspoon of applesauce",
    "Albuterol 90 mcg - 1 puff - 2 puffs every 6 hours as needed",
    "Fish oil 1000 mg - Take 3 capsules (3 mL) daily",
    "Fluconazole 150 mg - Take 1 tablet for a single dose",
  ])("%s ticks", (line) => {
    expect(beside(line)).toEqual([true, true, true]);
  });
});

// Only a how-often that is proved ticks beside named days, one or two lines a rule.
describe("how often beside days of the week, or in brackets", () => {
  const ticks = (directions: string) =>
    !read([
      "Losartan 50 mg - Take 1 tablet by mouth once daily",
      `Methotrexate 2.5 mg - Take 1 tablet ${directions}`,
      "Metformin 500 mg - Take 1 tablet by mouth twice daily",
    ])[1]!.doubt;

  it.each([
    ["another count", "2 times on Monday, Wednesday and Friday"],
    ["another count", "4 veces los lunes, miercoles y viernes"],
    ["another course", "for 2 days Monday, Wednesday and Friday"],
    ["another course", "por 2 dias lunes, miercoles y viernes"],
    ["more than once a day", "twice daily on Monday, Wednesday and Friday"],
    ["more than once a day", "BID HS on Monday, Wednesday and Friday"],
    ["more than once a day", "every 12 hours except Sunday"],
    ["more than once a day", "cada 12 horas lunes, miercoles y viernes"],
    ["more than once a day", "3 times daily Monday-Friday"],
    ["two parts of the day", "in the morning and at bedtime on Monday, Wednesday and Friday"],
    ["two hours of the clock", "3 times a week on Monday, Wednesday and Friday, at 8 am and 11 am"],
    ["two hours of the clock", "at 8 a.m. and 8 p.m. Monday and Thursday"],
    ["two hours of the clock", "at 9:00 and 21:00 on Monday, Wednesday and Friday"],
    ["two parts of the day", "Mon, Wed, Fri on waking and at bedtime"],
    ["a limit", "up to 3 times a week Monday, Wednesday and Friday"],
    ["a loose number", "max 2, Monday, Wednesday and Friday"],
    ["other weeks and months", "Monday, Wednesday and Friday, first week of the month"],
    ["days turned away", "none on Monday, Wednesday and Friday"],
    ["a change", "Monday, Wednesday and Friday, then daily"],
    ["which of them", "Monday, Wednesday or Friday"],
    ["a rate in brackets", "(1 tablet twice daily) daily"],
  ])("asks, %s: %j", (_, directions) => expect(ticks(directions)).toBe(false));

  it.each([
    "once every Sunday",
    "every other Monday",
    "weekly on Monday",
    "on Monday, Wednesday and Friday. Do not crush",
    "from Monday to Friday",
    "3 times a week on Monday, Wednesday and Friday",
    "3 veces por semana lunes, miercoles y viernes",
    "for 3 days on Monday, Wednesday and Friday",
    "on Monday, Wednesday and Friday for 7 days",
    "every Monday for 12 weeks",
    "at 8 am on Monday, Wednesday and Friday",
    "in the morning at 8 a.m. on Monday, Wednesday and Friday",
    "in the morning with breakfast on Monday, Wednesday and Friday",
    "on Monday, Wednesday and Friday 1 hour before breakfast",
  ])("ticks: %j", (directions) => expect(ticks(directions)).toBe(true));
});

describe("an allergy that names no medicine by its own name", () => {
  it.each([
    ["Fish oil 1000 mg - Take 1 capsule daily", "Fish - hives"],
    ["Amiodarone 200 mg - Take 1 tablet daily", "Iodine"],
    ["Amiodarone 200 mg - Take 1 tablet daily", "Contrast dye"],
    ["Glucosamine 500 mg - Take 1 tablet daily", "Shellfish"],
    ["Sulfacetamide 10% - Place 1 drop in both eyes twice daily", "Sulfa - rash"],
    ["Salsalate 500 mg - Take 1 tablet twice daily", "NSAIDs - hives"],
  ])("%s waits beside %s, and nothing else does", (line, allergy) => {
    const rows = read([
      "Losartan 50 mg - Take 1 tablet by mouth once daily",
      line,
      "Drug Allergies",
      "Penicillin - rash",
      allergy,
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, false]);
    expect(rows[1]!.source).toContain(allergy);
  });

  it.each([
    ["Hydrocortisone 10 mg", "Cortisone"],
    ["Prednisone 10 mg", "Cortisone - rash"],
    ["Dextroamphetamine 5 mg", "Amphetamine"],
    ["Medroxyprogesterone 10 mg", "Progesterone"],
    ["Hydrochlorothiazide 25 mg", "Chlorothiazide"],
    ["Esomeprazole 40 mg", "Omeprazole - rash"],
    ["Lovaza 1000 mg", "Fish - hives"],
  ])("%s waits beside its close kin %s, and nothing else does", (name, allergy) => {
    const rows = read([
      "Losartan 50 mg - Take 1 tablet by mouth once daily",
      `${name} - Take 1 tablet by mouth once daily`,
      "Drug Allergies:",
      allergy,
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, false]);
    expect(rows[1]!.source).toContain(allergy);
  });
});

describe("a heading read into the directions over it", () => {
  it.each([
    "At bedtime:",
    "**At bedtime:**",
    "At bedtime: ---",
    "Por la noche:",
    "Evening pills:",
    "Eye drops:",
    "For the heart:",
    "Las pastillas:",
  ])("%j ticks neither that medicine nor the one under it", (heading) => {
    const rows = read([
      ...["Losartan 50 mg", "Take 1 tablet by mouth once daily"],
      ...["Atorvastatin 40 mg", "Take 1 tablet by mouth at bedtime", heading],
      ...["Citalopram 20 mg", "Take 1 tablet by mouth once a day"],
      ...["Furosemide 40 mg", "Take 1 tablet by mouth every morning"],
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, false, false, true]);
    expect(rows[1]!.reading.unsure).toContain("directions");
  });

  it("costs nothing where a medicine's own dose ends in a colon", () => {
    const rows = read([
      ...["Losartan 50 mg", "1 tablet in the morning:"],
      ...["Citalopram 20 mg", "Take 1 tablet by mouth once a day"],
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, true]);
  });

  it("costs nothing where the directions only go on", () => {
    const rows = read([
      ...["Losartan 50 mg", "Take 1 tablet by mouth once daily", "with food"],
      ...["Citalopram 20 mg", "Take 1 tablet by mouth once a day"],
    ]);
    expect(rows.map(({ doubt }) => !doubt)).toEqual([true, true]);
  });
});

describe("an allergy to one medicine asks about the others of its kind", () => {
  const LIST = [
    ["Losartan", "Losartan 50 mg - Take 1 tablet by mouth once daily"],
    ["Tramadol", "Tramadol 50 mg - Take 1 tablet by mouth every 6 hours as needed"],
    ["Penicillin V potassium", "Penicillin V potassium 500 mg - Take 1 tablet by mouth twice daily"],
    ["Cephalexin", "Cephalexin 500 mg - Take 1 capsule by mouth twice daily"],
    ["Benazepril", "Benazepril 10 mg - Take 1 tablet by mouth once daily"],
    ["Naproxen", "Naproxen 500 mg - Take 1 tablet by mouth twice daily"],
    ["Atorvastatin", "Atorvastatin 20 mg - Take 1 tablet by mouth every evening"],
  ] as const;
  const held = (page: string[]) =>
    read(page)
      .filter(({ doubt }) => doubt)
      .map(({ reading }) => reading.values.name);
  const lines = LIST.map(([, line]) => line);

  it.each([
    ["Codeine - rash", ["Tramadol"]],
    ["Percocet - itching", ["Tramadol"]],
    // One penicillin asks about the penicillins, not about every beta-lactam.
    ["Amoxicillin - hives", ["Penicillin V potassium"]],
    ["Lisinopril - cough", ["Benazepril"]],
    ["Aspirin", ["Naproxen"]],
    ["Simvastatin - muscle pain", ["Atorvastatin"]],
    ["Azithromycin", []],
    ["Latex", []],
  ])("%j", (allergy, waiting) => {
    expect(held([...lines, "Allergies", allergy])).toEqual(waiting);
    expect(held([`Allergies: ${allergy}`, "Medications", ...lines])).toEqual(waiting);
  });

  it("shows the allergy with the row it holds", () => {
    const row = read([...lines, "Allergies", "Codeine - rash"]).find(
      ({ reading }) => reading.values.name === "Tramadol",
    );
    expect(row?.source).toContain("Codeine - rash");
  });
});

describe("an allergy's line holds what it is of, wherever its part stands", () => {
  const taken = (name: string) => `${name} - Take 1 tablet by mouth once daily`;
  const doubts = (page: string[]) =>
    read(page).map(({ reading, doubt }) => `${reading.values.name ?? ""}${doubt ? "?" : ""}`);

  it.each([
    ["Sulfa (Sulfonamide Antibiotics)", "Amoxicillin 500 mg", ["Losartan", "Amoxicillin"]],
    ["Penicillin antibiotics", "Doxycycline 100 mg", ["Losartan", "Doxycycline"]],
    ["Vancomycin - rash (antibiotic)", "Doxycycline 100 mg", ["Losartan", "Doxycycline"]],
    ["Penicillin and other antibiotics", "Doxycycline 100 mg", ["Losartan", "Doxycycline?"]],
    ["Antibiotics", "Doxycycline 100 mg", ["Losartan", "Doxycycline?"]],
    ["Morphine Sulfate - itching", "Tramadol 50 mg", ["Losartan", "Tramadol?"]],
    ["Lortab - itching", "Tramadol 50 mg", ["Losartan", "Tramadol?"]],
  ])("%j beside %j", (allergy, medicine, rows) => {
    const list = [taken("Losartan 50 mg"), taken(medicine)];
    expect(doubts(["Allergies", allergy, "Medications", ...list])).toEqual(rows);
    expect(doubts([...list, "Allergies", allergy])).toEqual(rows);
  });

  it("an allergy's salt is no other row's", () => {
    const list = [taken("Ferrous sulfate 325 mg"), taken("Tramadol 50 mg")];
    const rows = ["Ferrous sulfate", "Tramadol?"];
    expect(doubts(["Allergies", "Morphine Sulfate - itching", "Medications", ...list])).toEqual(rows);
    expect(doubts([...list, "Allergies", "Morphine Sulfate - itching"])).toEqual(rows);
  });

  // A letter off, another name for it, or a kind said by its name.
  it.each([
    ["Penicilin - rash", "Amoxicillin 500 mg"],
    ["Codine", "Oxycodone 5 mg"],
    ["Paracetamol", "Tylenol 500 mg"],
    ["SMZ-TMP - rash", "Sulfamethoxazole-Trimethoprim 800-160 mg"],
    ["Steroids", "Prednisone 5 mg"],
    ["SSRIs", "Sertraline 50 mg"],
    ["Thiazides", "Hydrochlorothiazide 25 mg"],
    ["Calcium channel blockers", "Amlodipine 5 mg"],
    ["Anti-inflammatories", "Ibuprofen 400 mg"],
  ])("%j holds %j", (allergy, medicine) => {
    const list = [taken("Losartan 50 mg"), taken(medicine)];
    expect(read(["Allergies", allergy, "Medications", ...list]).map(({ doubt }) => !!doubt)).toEqual([
      false,
      true,
    ]);
    expect(read([...list, "Allergies", allergy]).at(1)?.doubt).toBeTruthy();
  });

  it("one that can't be told holds every row", () => {
    const list = [taken("Losartan 50 mg"), taken("Metformin 500 mg")];
    expect(read(["Allergies", "Zorblaxin - rash", "Medications", ...list]).every(({ doubt }) => doubt)).toBe(
      true,
    );
  });
});

describe("an allergies' line is told item by item, on the part's own line too", () => {
  const taken = (name: string) => `${name} - Take 1 tablet by mouth once daily`;
  const LIST = (medicine: string) => [taken("Finasteride 5 mg"), taken(medicine), taken("Metformin 500 mg")];
  const PLACES = (allergy: string, medicine: string) => [
    ["Allergies", allergy, "Medications", ...LIST(medicine)],
    [`Allergies: ${allergy}`, "Medications", ...LIST(medicine)],
    [...LIST(medicine), "Allergies", allergy],
    [...LIST(medicine), "Allergies", "Latex", allergy],
    [...LIST(medicine), `Allergies: ${allergy}`],
  ];

  it.each([
    ["PCNs", "Amoxicillin 500 mg"],
    ["Rocephin - hives", "Ceftriaxone 1 g"],
    ["Biaxin", "Clarithromycin 500 mg"],
    ["Omnicef - rash", "Cefdinir 300 mg"],
    ["Z-Pack", "Azithromycin 250 mg"],
    ["Percodan", "Oxycodone 5 mg"],
    ["MS Contin", "Morphine 15 mg"],
    ["MS Contin", "Tramadol 50 mg"],
    ["Sulpha", "Sulfamethoxazole-Trimethoprim 800-160 mg"],
    ["Tylenol #3", "Tramadol 50 mg"],
    ["Potassium - rash", "Klor-Con 10 mEq"],
    ["Latex, Zorblaxin", "Amoxicillin 500 mg"],
    ["Codeine, Zorblaxin", "Amoxicillin 500 mg"],
  ])("%j holds %j wherever it stands", (allergy, medicine) => {
    for (const page of PLACES(allergy, medicine))
      expect([page, !!read(page).find(({ source }) => source.includes(medicine))?.doubt]).toEqual([
        page,
        true,
      ]);
  });

  it.each([
    "Seasonal",
    "Adhesive tape - skin irritation",
    "Red dye",
    "Bananas, avocado, kiwi",
    "Latex, natural rubber",
    "Neosporin - rash",
    "Latex - contact dermatitis",
    "Shellfish - shortness of breath, swelling",
    "Penicillin - rash, noted 3/4/2015",
  ])("%j costs the others nothing", (allergy) => {
    const page = ["Allergies", allergy, "Medications", ...LIST("Losartan 50 mg")];
    expect(read(page).map(({ doubt }) => !!doubt)).toEqual([false, false, false]);
  });

  it.each(["1 at bedtime:", "One daily:", "Inject 10 units at bedtime:", "Take a tablet daily:"])(
    "%j is no heading",
    (line) => {
      const page = [taken("Finasteride 5 mg"), "Metformin 500 mg", line, taken("Losartan 50 mg")];
      expect(read(page).at(2)?.doubt).toBeFalsy();
    },
  );

  it.each(["Refills:", "Qty:", "Pharmacy:"])("%j left blank at the end is no heading", (line) => {
    expect(read([...LIST("Losartan 50 mg"), line]).map(({ doubt }) => !!doubt)).toEqual([
      false,
      false,
      false,
    ]);
  });
});
