import type { FixturePage } from "./pages.fixture";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { missedRows } from "./medicationListRules";
import { medicationListTarget, weighList } from "./medicationListTarget";
import { at, MEDICATION_PAGES, OTHER_PAGES, PAGE_DRUGS, typed } from "./pages.fixture";
import { level, scanTokens } from "./scanText";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});

/** As the phone hands a still over: turned level (`textCapture.ts`). */
const rowsOf = (lines: readonly ScanLine[]) => target.readRows({ lines: level(lines), barcodes: [] });
const said = (values: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, scanTokens(value ?? "").join(" ")]));
const asRead = (lines: readonly ScanLine[]) =>
  rowsOf(lines).map(({ reading, doubt }) => ({
    values: said(reading.values),
    unsure: [...reading.unsure].sort(),
    doubt: doubt ?? null,
  }));
const asRight = ({ rows }: FixturePage) =>
  rows.map(({ values, unsure = [], doubt }) => ({
    values: said(values),
    unsure: [...unsure].sort(),
    doubt: doubt ?? null,
  }));

describe("medicationListTarget", () => {
  it.each(MEDICATION_PAGES.map((page) => [page.id, page] as const))("reads page %s", (_, page) => {
    expect(asRead(page.lines)).toEqual(asRight(page));
  });

  it("fills a row's name read a letter off with the one listed medicine that near, as a label's is", () => {
    const rows = rowsOf(
      typed(
        "Lisinoprii 10 mg tablet",
        "Take 1 tablet by mouth daily",
        "Zyxoprane 5 mg tablet",
        "Take 1 tablet daily",
      ),
    );
    expect(rows.map(({ reading }) => [reading.values.name, reading.values.nameRead])).toEqual([
      ["Lisinopril", undefined],
      [undefined, "Zyxoprane"],
    ]);
  });

  it("leaves in doubt the line over a stop word that heads what follows, and whatever lost words to no field", () => {
    const doubts = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt }) => `${reading.values.name}: ${doubt ?? "sure"}`);
    // The word may have been said of the line over it.
    expect(
      doubts("Lisinopril 10 mg tablet", "Metformin 500 mg tablet", "Discontinued", "Amlodipine 5 mg tablet"),
    ).toEqual(["Lisinopril: page", "Metformin: unsure", "Amlodipine: stopped"]);
    // A time before the medicine that a verb's directions can't take in.
    expect(
      doubts("Bedtime: sertraline 50 mg take 2 tablets", "Lisinopril 10 mg take 1 tablet daily"),
    ).toEqual(["Sertraline: unsure", "Lisinopril: sure"]);
  });

  it("never calls sure a row whose line says stopped, held, changed or a condition no rule read", () => {
    const doubts = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt }) => `${reading.values.name}: ${doubt ?? "sure"}`);
    // The code review's variants (2026-12-24), a state or an instruction between slashes.
    expect(
      doubts(
        "Warfarin / 5 mg / 1 tablet daily / discontinued 3/4",
        "Lisinopril / 10 mg / 1 daily / stopped in March",
        "Metoprolol / 25 mg / 1 twice a day / only if pulse over 60",
        "Metformin / 500 mg / 1 twice a day / do not take before scan",
        "Sertraline / 50 mg / 1 daily / finished",
        "Atorvastatin / 40 mg / 1 at bedtime / off for now",
        "Amlodipine / 5 mg / 1 daily",
      ),
    ).toEqual([
      "Warfarin: stopped",
      "Lisinopril: stopped",
      "Metoprolol: unsure",
      "Metformin: unsure",
      "Sertraline: unsure",
      "Atorvastatin: unsure",
      "Amlodipine: page",
    ]);
    // A table of the person's own making: a state in a column no header word names, among other answers.
    expect(
      doubts(
        "Pill\tSize\tBreakfast\tNow",
        "Lisinopril\t10 mg\t1\tok",
        "Metformin\t500 mg\t1\tok",
        "Warfarin\t5 mg\t1\tstopped",
      ),
      // "ok" there is a word no value took: the rows it stands in are left for the person to tick.
    ).toEqual(["Lisinopril: unsure", "Metformin: unsure", "Warfarin: stopped"]);
    // A Stopped column: a day or a yes stops it, and "still taking" doesn't; a page with such a column has no sure row.
    expect(
      doubts(
        "Medication\tStrength\tDirections\tStopped",
        "Lisinopril\t10 mg\tTake 1 tablet daily\tstill taking",
        "Warfarin\t5 mg\tTake 1 tablet daily\tYes",
        "Metformin\t500 mg\tTake 1 tablet twice daily\tnot stopped",
      ),
    ).toEqual(["Lisinopril: page", "Warfarin: stopped", "Metformin: unsure"]);
    // A sentence at a line's start that says a listed medicine is taken again is a row in doubt.
    expect(
      doubts(
        "Lisinopril 10 mg tablet daily",
        "Metformin 500 mg tablet twice daily",
        "Taking the aspirin again",
      ),
    ).toEqual(["Lisinopril: sure", "Metformin: sure", "Aspirin: unsure"]);
    // Words anywhere in a row's lines.
    expect(
      doubts(
        "Lisinopril 10 mg tablet",
        "Take 1 tablet daily",
        "Metoprolol 25 mg tablet",
        "Take 1 tablet twice daily",
        "dose changed 12/01",
        "Furosemide 20 mg tablet",
        "Take 1 tablet daily, paused while away",
      ),
      // The line that names no medicine is a row of its own too, in doubt with its words shown.
    ).toEqual(["Lisinopril: page", "Metoprolol: unsure", "undefined: unsure", "Furosemide: unsure"]);
  });

  it("lets no words beside a medicine pass unread: after a brand, in a slot set apart, said twice, or a mark", () => {
    const doubts = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt }) => `${reading.values.name}: ${doubt ?? "sure"}`);
    // An independent read's lines (2026-12-24). After "known as" only the one word is the brand.
    expect(
      doubts(
        "Lisinopril 10 mg tablet aka Zestril - replaced by losartan",
        "Take 1 tablet daily",
        "Metformin 500 mg tablet, also known as Glucophage, only on Mondays",
        "Take 1 tablet daily",
        "Amlodipine 5 mg tablet, also known as Norvasc",
        "Take 1 tablet daily",
      ),
    ).toEqual(["Lisinopril: unsure", "Metformin: unsure", "Amlodipine: page"]);
    // A token is counted: a second dose in the notes isn't excused by the strength, nor a bare day by a count.
    expect(
      doubts(
        "Medication\tStrength\tDirections\tInitials",
        "Warfarin\t5 mg\tTake 1 tablet daily\ttake 5 daily",
        "Lisinopril\t10 mg\tTake 1 tablet daily\t1/5",
        "Metformin\t500 mg\tTake 1 tablet daily\t",
      ),
    ).toEqual(["Warfarin: unsure", "Lisinopril: unsure", "Metformin: page"]);
    // A mark is a token.
    expect(doubts("Warfarin / 5 mg / 1 daily / ✗", "Lisinopril / 10 mg / 1 daily")).toEqual([
      "Warfarin: unsure",
      "Lisinopril: page",
    ]);
    // A slot set apart holds its own words and no more: what follows is read for a state, and left over.
    expect(
      doubts(
        "Warfarin 5 mg tablet",
        "Take 1 tablet daily",
        "Route: oral, on hold",
        "Lisinopril 10 mg tablet",
        "Take 1 tablet daily",
        "30 day supply, do not take with aspirin",
        "Metformin 500 mg tablet",
        "Take 1 tablet daily",
        "Qty 30 - stopped 3/4",
        "Amlodipine 5 mg tablet",
        "Take 1 tablet daily",
        "Last filled: 3/4/2026 - no longer taking",
        "Sertraline 50 mg tablet",
        "Take 1 tablet daily",
        "Qty 30 Refills 2",
      ),
    ).toEqual([
      "Warfarin: stopped",
      "Lisinopril: unsure",
      "Metformin: stopped",
      "Amlodipine: stopped",
      "Sertraline: page",
    ]);
  });

  it("never calls sure a value that may be another line's: a block's time, a number where no strength was read", () => {
    const doubts = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(
        ({ reading, doubt }) =>
          `${reading.values.name} ${reading.values.directions ?? "-"}: ${doubt ?? "sure"}`,
      );
    // A time of day alone on a line between medicines may be the one above's or the next one's.
    expect(doubts("7:00 AM", "Lisinopril 10 mg", "8:00 AM", "Amlodipine 5 mg", "Sertraline 50 mg")).toEqual([
      "Lisinopril 8:00 AM: unsure",
      "Amlodipine -: unsure",
      "Sertraline -: unsure",
    ]);
    // "NAME 20-25 TAB": with no strength read, a number that opens the directions may be the strength.
    const bare = rowsOf(typed("Lisinopril 20-25 TAB", "Sertraline 50 mg tablet", "Metformin 500 mg tablet"));
    expect(bare.filter(({ reading, doubt }) => !reading.values.strength && !doubt)).toEqual([]);
  });

  it("reads the person the page is about into no field", () => {
    const page = MEDICATION_PAGES.find(({ id }) => id === "PharmacyTable")!;
    expect(page.lines.map((line) => line.text).join(" ")).toContain("SAMPLEWOOD");
    const read = JSON.stringify(rowsOf(page.lines).map(({ reading }) => reading));
    expect(read).not.toMatch(/samplewood|1948|sample lane/i);
  });

  // flow1 (2026-12-24): a message and a visit summary that named medicines offered no list.
  it("gives the listed medicines a page only mentions, each a question, when it names two or more", () => {
    const note = OTHER_PAGES.find(({ id }) => id === "VisitNote")!;
    const mentions = target.readMentions!({ lines: note.lines, barcodes: [] });
    expect(mentions.map(({ reading }) => reading.values)).toEqual([
      { name: "Lisinopril" },
      { name: "Warfarin" },
      // As the page names it.
      { name: "Tylenol" },
    ]);
    expect(mentions.every(({ doubt }) => doubt === "unsure")).toBe(true);
    expect(mentions[1]!.source).toBe("Dr. Lark stopped the warfarin after the fall.");
    // One medicine named is a mention, and words that name none are words.
    expect(
      target.readMentions!({ lines: typed("She takes lisinopril now.", "Walk daily."), barcodes: [] }),
    ).toEqual([]);
    expect(
      target.readMentions!({ lines: OTHER_PAGES.find(({ id }) => id === "Words")!.lines, barcodes: [] }),
    ).toEqual([]);
  });

  it.each(OTHER_PAGES.map((page) => [page.id, page] as const))("reads nothing from page %s", (_, page) => {
    expect(asRead(page.lines)).toEqual([]);
  });

  /** Each row's name, with "(stopped)" where the page says so, and its directions. */
  const brief = (lines: readonly ScanLine[]) =>
    rowsOf(lines).map(
      ({ reading: { values }, doubt }) =>
        `${values.name ?? values.nameRead}${doubt === "stopped" ? " (stopped)" : ""}: ${values.directions ?? ""}`,
    );

  it("reads two medicines side by side as two, each with its own directions", () => {
    expect(
      brief([
        at(0, 0, "Lisinopril 10 mg tablet"),
        at(400, 0, "Metformin 500 mg tablet"),
        at(0, 1, "Take 1 tablet by mouth daily"),
        at(400, 1, "Take 1 tablet twice daily"),
      ]),
    ).toEqual(["Lisinopril: Take 1 tablet by mouth daily", "Metformin: Take 1 tablet twice daily"]);
  });

  // flow2 (2026-12-24): a portal's tabs over its list read as a table's top row, so no medicine was a row.
  it("takes no row for a table's top that names no column for the medicine or how it is taken", () => {
    expect(
      brief([
        at(60, 0, "Active"),
        at(380, 0, "Refills"),
        at(40, 1.5, "Lisinopril 10 mg"),
        at(40, 2.5, "1 tablet every morning"),
        at(40, 4, "Metformin 500 mg"),
        at(40, 5, "1 tablet twice a day"),
      ]),
    ).toEqual(["Lisinopril: 1 tablet every morning", "Metformin: 1 tablet twice a day"]);
  });

  it("keeps a medicine whose line ends in a range or a piece of a phone number", () => {
    expect(
      brief([
        at(0, 0, "Losartan 50 mg tablet"),
        at(0, 1, "Take 1 tablet by mouth daily"),
        at(0, 2, "Acetaminophen 500 mg tablet take 1 every 4-6"),
        at(0, 3, "Metformin 500 mg tablet refills 555-0102"),
      ]).map((row) => row.split(":")[0]),
    ).toEqual(["Losartan", "Acetaminophen", "Metformin"]);
  });

  it("stops the medicine a stop line is about, and no other", () => {
    const names = (lines: readonly ScanLine[]) => brief(lines).map((row) => row.split(":")[0]);
    expect(names([at(0, 0, "Losartan 50 mg tablet"), at(0, 1, "Stop taking: Warfarin 5 mg tablet")])).toEqual(
      ["Losartan", "Warfarin (stopped)"],
    );
    expect(
      names([
        at(0, 0, "Losartan 50 mg tablet"),
        at(0, 1, "Discontinued on 3/2/2026"),
        at(0, 2, "Metformin 500 mg tablet"),
      ]),
    ).toEqual(["Losartan (stopped)", "Metformin"]);
    expect(
      names([
        at(0, 0, "Losartan 50 mg tablet"),
        at(0, 1, "Suspendidos"),
        at(0, 2, "Furosemide 20 mg tablet"),
      ]),
    ).toEqual(["Losartan", "Furosemide (stopped)"]);
  });

  const pasted = (...lines: string[]) =>
    rowsOf(typed(...lines)).map(({ reading: { values }, doubt }) =>
      [values.name ?? `? ${values.nameRead}`, values.strength, doubt].filter(Boolean).join(" "),
    );

  it("names the value a row's doubt is about, and says when the doubt is all in it", () => {
    const of = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt, byField }) =>
        [reading.values.name, doubt, reading.unsure.join("+"), byField && "by field"]
          .filter(Boolean)
          .join(" "),
      );
    const after = ["Take 1 tablet daily", "Metformin 500 mg tablet", "Take 1 tablet daily"];
    // A misread digit mended into the strength, or a letter into the name: that value's doubt alone.
    expect(of("Lisinopril 1O mg tablet", ...after)).toEqual([
      "Lisinopril unsure strength by field",
      "Metformin",
    ]);
    expect(of("L1sinopril 10 mg tablet", ...after)).toEqual(["Lisinopril unsure name by field", "Metformin"]);
    // Directions that break off are the directions' doubt.
    expect(of("Lisinopril 10 mg tablet", "Take 1 tablet daily with water and", ...after.slice(1))).toEqual([
      "Lisinopril unsure directions by field",
      "Metformin",
    ]);
    // A word no value took is no value's doubt, and the page then leaves no row sure.
    expect(of("Lisinopril 10 mg tablet", "Take 1 tablet daily", "hypertension", ...after.slice(1))).toEqual([
      "Lisinopril unsure",
      "Metformin page",
    ]);
    // Where the page itself is in doubt, a row's doubt is never all in its values: the value is still named.
    expect(of("Lisinopril 10 mg tablet", "Metformin 500 mg tablet", "Take 1 tablet daily")).toEqual([
      "Lisinopril unsure directions",
      "Metformin page",
    ]);
  });

  it("reads directions after a label that may name the reason as directions, never as a proved reason", () => {
    const of = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading: { values }, doubt }) =>
        [values.directions ?? "-", values.reason ?? "-", doubt ?? "sure"].join(" | "),
      );
    expect(
      of(
        "Lisinopril 10 mg tablet",
        "Use: Take 1 tablet daily",
        "Metformin 500 mg tablet",
        "Uso: Tomar 1 tableta al día",
        "Losartan 50 mg tablet",
        "Take: 1 tablet daily",
        "Sertraline 50 mg tablet - Use: Take 1 tablet daily",
      ),
    ).toEqual([
      "Take 1 tablet daily | - | sure",
      "Tomar 1 tableta al día | - | sure",
      "1 tablet daily | - | sure",
      "Take 1 tablet daily | - | sure",
    ]);
    // What it is for under the same label is the reason still; with a word of how in it, for the person's look.
    expect(
      of(
        "Lisinopril 10 mg tablet",
        "Use: high blood pressure",
        "Metformin 500 mg tablet",
        "Use: pain at night",
      ),
    ).toEqual(["- | high blood pressure | sure", "- | pain at night | unsure"]);
  });

  it("keeps what a medicine is for out of its directions, in a value of its own", () => {
    const of = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading: { values, unsure }, doubt, byField }) =>
        [values.directions, values.reason, doubt, unsure.join("+"), byField && "by field"]
          .filter(Boolean)
          .join(" | "),
      );
    // Under its own label on a line under its medicine, the page proves what it is. After "for" where a mark
    // sets it off it is in any words still: for the person's look, and that look settles the row.
    expect(
      of(
        "Lisinopril 10 mg tablet",
        "Take 1 tablet daily",
        "Indication: hypertension",
        "Metformin 500 mg tablet: Take 1 tablet twice daily with meals, for diabetes",
        "Losartan 50 mg tablet - Take 1 tablet daily (para la presión)",
      ),
    ).toEqual([
      "Take 1 tablet daily | hypertension",
      "Take 1 tablet twice daily with meals | diabetes | unsure | reason | by field",
      "Take 1 tablet daily | la presión | unsure | reason | by field",
    ]);
    // Set off with no word for what it is, before the directions or after: out of them, and the row in doubt.
    expect(
      of(
        "Lisinopril 10 mg tablet daily - high blood pressure",
        "Metformin 500 mg - diabetes - 1 tablet twice daily",
        "Sertraline 50 mg tablet 1 daily mood",
      ),
    ).toEqual([
      "daily | high blood pressure | unsure | reason",
      "1 tablet twice daily | diabetes | unsure | reason",
      "1 daily | mood | unsure | reason",
    ]);
    // What goes on with how it is taken stays: a need, a limit, a number said again, a sentence's own "for".
    expect(
      of(
        "Lisinopril 10 mg tablet - 1 daily, as needed for swelling",
        "Metformin 500 mg tablet - Take 1 tablet 2 (two) times a day for diabetes",
        "Sertraline 50 mg tablet mornings only",
      ),
    ).toEqual([
      "1 daily, as needed for swelling",
      "Take 1 tablet 2 (two) times a day for diabetes",
      "mornings only | unsure | directions | by field",
    ]);
    // Words that may say a state are no reason: they stay where they were, and the row is never sure.
    expect(
      of("Lisinopril 10 mg tablet daily - stopped for cough", "Metformin 500 mg tablet daily")[0],
    ).toMatch(/stopped|unsure|page/);
  });

  it("reads a Reason column as what the medicine is for, but not beside a column for when it was stopped", () => {
    const table = (...rows: string[][]) =>
      rowsOf(
        rows.flatMap((cells, y) => cells.flatMap((cell, x) => (cell ? [at(x * 260, y, cell)] : []))),
      ).map(({ reading: { values }, doubt }) => [values.directions, values.reason ?? "-", doubt].join(" | "));
    expect(
      table(
        ["Medication", "Directions", "Indication"],
        ["Lisinopril 10 mg tablet", "Take 1 tablet daily", "Hypertension"],
        ["Metformin 500 mg tablet", "Take 1 tablet twice daily", "Type 2 diabetes"],
      ),
    ).toEqual(["Take 1 tablet daily | Hypertension | ", "Take 1 tablet twice daily | Type 2 diabetes | "]);
    // A cell there that may say a state is no reason: it goes into no value, and its row is never sure.
    expect(
      table(
        ["Medication", "Directions", "Indication"],
        ["Lisinopril 10 mg tablet", "Take 1 tablet daily", "BP too low, doctor took her off"],
        ["Metformin 500 mg tablet", "Take 1 tablet twice daily", "Diabetes"],
      )[0],
    ).toMatch(/ \| - \| (?:unsure|stopped)$/);
    expect(
      table(
        ["Medication", "Directions", "Reason", "Stopped"],
        ["Lisinopril 10 mg tablet", "Take 1 tablet daily", "cough", "3/4/2026"],
        ["Metformin 500 mg tablet", "Take 1 tablet twice daily", "", ""],
      ),
      // The column's day is its row's: the row with none is as read.
    ).toEqual(["Take 1 tablet daily | - | stopped", "Take 1 tablet twice daily | - | "]);
  });

  it("names a row's doubted values only where the row is in doubt: a name alone unticks nothing", () => {
    for (const page of MEDICATION_PAGES)
      for (const { reading, doubt, byField } of rowsOf(page.lines)) {
        const filled = reading.unsure.filter((key) => reading.values[key]);
        if (filled.length) expect(doubt, page.id).toBe("unsure");
        if (byField) expect([doubt, reading.unsure.length > 0], page.id).toEqual(["unsure", true]);
      }
  });

  it("reads two medicines on one line as two, and a combination as one", () => {
    expect(pasted("Lisinopril 10 mg tablet, Metformin 500 mg tablet", "Losartan 50 mg tablet")).toEqual([
      "Lisinopril 10 mg",
      "Metformin 500 mg",
      "Losartan 50 mg",
    ]);
    expect(pasted("Hydrocodone 5 mg, Acetaminophen 325 mg tablet")).toHaveLength(1);
  });

  it("gives a name no list has, alone over its strength, a row of its own", () => {
    expect(pasted("Losartan 50 mg tablet", "Zqxprn", "25 mg capsule", "Metformin 500 mg tablet")).toEqual([
      "Losartan 50 mg",
      "? Zqxprn 25 mg",
      "Metformin 500 mg",
    ]);
  });

  it("reads a stop said at the end of a medicine's line, with a mark before it or none", () => {
    expect(pasted("Losartan 50 mg tablet DISCONTINUED", "Metformin 500 mg tablet (stopped 3/2026)")).toEqual([
      "Losartan 50 mg stopped",
      "Metformin 500 mg stopped",
    ]);
    // Directions may end so too: they stop nothing, and the row is left for the person to read.
    expect(pasted("Losartan 50 mg tablet", "Take 1 daily until stopped")).toEqual(["Losartan 50 mg unsure"]);
  });
  it("keeps a salt wrapped under its name with that medicine, and gives a name over its own strength its own row", () => {
    for (const under of ["Hydrochloride", "Succinate", "Tartrate", "Besylate", "Potassium", "Clorhidrato"])
      expect(
        pasted("Metformin", under, "500 mg tablet", "Take 1 tablet daily").map((row) => row.split(" ")[0]),
      ).toEqual(["Metformin"]);
    expect(pasted("Lisinopril", "Zorvatrx", "40 mg tablet", "Take 1 tablet daily")).toEqual([
      "Lisinopril unsure",
      "? Zorvatrx 40 mg page",
    ]);
    // A name no list has, with a digit misread into it or a form before its strength, is still its own row.
    expect(
      rowsOf(typed("Losartan 50 mg tablet", "Zqx9rn", "25 mg capsule")).map(
        ({ reading }) => reading.values.strength,
      ),
    ).toEqual(["50 mg", "25 mg"]);
    expect(pasted("Losartan 50 mg tablet", "Zqxprn", "Tablet 40 mg")).toEqual([
      "Losartan 50 mg",
      "? Zqxprn 40 mg",
    ]);
  });

  it("stops no medicine for a stop word that is part of its directions", () => {
    for (const said of [
      "Losartan 50 mg tablet take 1 daily, do not stop taking",
      "Losartan 50 mg tablet take 1 daily not stopped",
      "Losartan 50 mg tablet take 1 daily until all completed",
      "Losartan 50 mg tablet take until course completed",
      "Losartan 50 mg tablet (not expired)",
      "Losartan 50 mg tablet (ended up doubled)",
    ])
      expect(
        pasted(said).map((row) => row.replace(/ (?:unsure|page)$/, "")),
        said,
      ).toEqual(["Losartan 50 mg"]);
    expect(brief(typed("Losartan 50 mg tablet take until completed"))).toEqual([
      "Losartan: take until completed",
    ]);
    expect(brief(typed("Losartan 50 mg tablet", "Stop taking and call if you feel faint"))[0]).not.toContain(
      "(stopped)",
    );
  });

  it("reads two medicines on one line with no comma between them as two, where the first says its form", () => {
    expect(pasted("Lisinopril 10 mg tablet Metformin 500 mg tablet")).toEqual([
      "Lisinopril 10 mg",
      "Metformin 500 mg",
    ]);
    // With no form of its own the first is half of a combination: one row, in doubt.
    expect(pasted("Losartan 50 mg Hydrochlorothiazide 12.5 mg tablet")).toHaveLength(1);
  });

  it("takes a stop line that ends in a colon as the heading of what follows, never of the one above", () => {
    for (const heading of ["Stopped:", "Stop taking:"])
      expect(pasted("Losartan 50 mg tablet", heading, "Warfarin 5 mg tablet"), heading).toEqual([
        "Losartan 50 mg page",
        "Warfarin 5 mg stopped",
      ]);
    expect(pasted("Losartan 50 mg tablet", "Stop taking: Zyxoprane 5 mg tablet")).toEqual([
      "Losartan 50 mg page",
      "? Zyxoprane 5 mg stopped",
    ]);
  });

  it("ticks a name no list has from typed text, and leaves it for a look when read off a picture", () => {
    const lines = level(
      typed("Zorvexa 10 mg tablet", "Take 1 tablet daily", "Lisinopril 10 mg tablet", "Take 1 tablet daily"),
    );
    const read = (seen?: true) =>
      target
        .readRows({ lines, barcodes: [], ...(seen && { seen }) })
        .map(({ reading, doubt, byField }) => [
          reading.values.name ?? reading.values.nameRead,
          doubt ?? "sure",
          reading.unsure.join(),
          !!byField,
        ]);
    expect(read()).toEqual([
      ["Zorvexa", "sure", "", false],
      ["Lisinopril", "sure", "", false],
    ]);
    expect(read(true)).toEqual([
      ["Zorvexa", "unsure", "name", true],
      ["Lisinopril", "sure", "", false],
    ]);
  });

  it("takes what a medicine is for out of the directions when it is said before them, and never ticks it in", () => {
    const read = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading: { values, unsure }, doubt, byField }) =>
        [
          values.directions,
          values.reason ?? "-",
          doubt ?? "sure",
          unsure.join(),
          byField ? "by field" : "",
        ].join(" | "),
      );
    expect(
      read("Lisinopril 10 mg for blood pressure, one in the morning", "Metformin 500 mg one twice a day"),
    ).toEqual([
      "one in the morning | blood pressure | unsure | reason | by field",
      "one twice a day | - | sure |  | ",
    ]);
    // At the end it stays as printed; "for 5 days" is how long, not what for.
    expect(read("Lisinopril 10 mg one at bedtime for blood pressure")[0]).toMatch(
      /^one at bedtime for blood pressure \| - \|/,
    );
    expect(read("Metformin 500 mg for 5 days, one twice a day")[0]).toMatch(/ \| - \| /);
  });

  it("keeps how a medicine is taken in its directions, whatever a comma sets off", () => {
    const directions = (line: string) => rowsOf(typed(line))[0]?.reading.values;
    expect(directions("Metformin 500 mg tablet - Take 1 tablet daily, swallow whole")).toMatchObject({
      directions: "Take 1 tablet daily, swallow whole",
    });
    expect(
      directions("Metformin 500 mg tablet - Take 1 tablet daily, do not crush or chew")?.reason,
    ).toBeUndefined();
  });

  it("takes a dose for the strength with no doubt only where one whole one is taken, or no amount is said", () => {
    const doubts = (how: string) =>
      rowsOf(typed("Medication\tDose\tDirections", `Warfarin\t2.5 mg\t${how}`)).map(
        ({ reading, doubt }) => `${reading.values.strength} ${doubt ?? "sure"} ${reading.unsure.join()}`,
      );
    expect(doubts("Take one tablet daily")).toEqual(["2.5 mg sure "]);
    expect(doubts("daily")).toEqual(["2.5 mg sure "]);
    for (const how of [
      "Take a half tablet daily",
      "Take one quarter tablet daily",
      "Take 1 1/2 tablets daily",
      "2 at night",
      "Take 1 tablet in the morning and 2 at night",
      "Take 1 tablet daily for 5 days then 2 daily",
    ])
      expect(doubts(how), how).toEqual(["2.5 mg unsure strength"]);
  });

  it("keeps a medicine's own words out of its reason, and a mended digit in doubt whatever else the line holds", () => {
    const [row] = rowsOf(typed("Metformin 500 mg (extended release) - Take 1 tablet daily"));
    expect(row?.reading.values.reason).toBeUndefined();
    const [mended] = rowsOf(typed("Lisinopril 1O mg tablet - Take 1 tablet daily for 10 days"));
    expect([mended?.reading.values.strength, mended?.doubt]).toEqual(["10 mg", "unsure"]);
  });

  it("keeps a warning with a phone number in it beside its medicine", () => {
    const rows = rowsOf(
      typed("Warfarin 5 mg tablet", "Take 1 tablet daily", "Call 555-555-0142 if unusual bleeding occurs"),
    );
    expect(rows[0]?.source).toContain("Call 555-555-0142 if unusual bleeding occurs");
  });
});

describe("a line that gave no row and looks like a medicine", () => {
  const ROWS = [
    "Medications",
    "Lisinopril 10 mg tablet",
    "Take 1 tablet daily",
    "Metformin 500 mg tablet",
    "Take 1 tablet twice daily",
  ];
  const names = (lines: readonly string[]) =>
    rowsOf(typed(...lines)).map(({ reading, doubt, source }) =>
      `${reading.values.name ?? "-"} ${doubt === "missed" ? `(missed: ${source})` : ""}`.trim(),
    );
  const matchName = (text: string) => matchDrug(text, NAMES);

  it("is offered after the read rows, with the listed name it says, and its line as its source", () => {
    expect(names([...ROWS, "also gabapentin"])).toEqual([
      "Lisinopril",
      "Metformin",
      "Gabapentin (missed: also gabapentin)",
    ]);
    // The read rows are what they are without it, in their order.
    const read = (lines: readonly string[]) =>
      asRead(typed(...lines)).filter(({ doubt }) => doubt !== "missed");
    expect(read([...ROWS, "also gabapentin"]).map(({ values }) => values)).toEqual(
      read(ROWS).map(({ values }) => values),
    );
  });

  it("is none for a note that names no medicine and says no strength, a heading, or a line under allergies", () => {
    for (const extra of [["Ask about the little white ones"], ["Page 1 of 2"], ["Allergies", "Penicillin"]])
      expect(names([...ROWS, ...extra]), extra.join(" / ")).toEqual(["Lisinopril", "Metformin"]);
  });

  it("holds a strength with no name, for the person to name; and is none for a name a row already has", () => {
    expect(missedRows(["the little white one 25 mg at night"], { matchName })).toEqual([
      {
        reading: { values: { strength: "25 mg" }, unsure: [] },
        source: "the little white one 25 mg at night",
        doubt: "missed",
      },
    ]);
    const has = [{ reading: { values: { name: "Lisinopril" }, unsure: [] }, source: "Lisinopril 10 mg" }];
    expect(missedRows(["she takes the lisinopril with breakfast"], { matchName }, has)).toEqual([]);
    // Another strength of it may be another medication: offered.
    expect(missedRows(["lisinopril 20 mg, the old bottle"], { matchName }, has)).toHaveLength(1);
  });

  it("proves nothing of what the text is: a page is no more a medication list for it", () => {
    const proven = { reading: { values: { name: "Lisinopril", strength: "10 mg" }, unsure: [] }, source: "" };
    const missed = {
      reading: { values: { name: "Metformin", strength: "500 mg" }, unsure: [] },
      source: "",
      doubt: "missed" as const,
    };
    expect(weighList([proven, missed])).toBe(0);
    expect(weighList([proven, { ...missed, doubt: undefined }])).toBe(2);
  });
});
