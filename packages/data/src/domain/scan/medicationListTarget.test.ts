import type { FixturePage } from "./pages.fixture";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { drugNames, genericOfDrug, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";
import { missedRows } from "./medicationListRules";
import { medicationListTarget, weighList } from "./medicationListTarget";
import { at, MEDICATION_PAGES, OTHER_PAGES, PAGE_DRUGS, typed, TYPED_LIST } from "./pages.fixture";
import { level, scanTokens } from "./scanText";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  nearName: (text) => nearDrug(text, NAMES),
  genericOf: (name) => genericOfDrug(name, NAMES),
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

  it.each([
    ["the Greek letter", "50 \u03bcg"],
    ["the micro sign", "50 \u00b5g"],
    ["a u", "50 ug"],
  ])("reads a microgram written with %s as mcg, and its row as sure as any", (_, strength) => {
    expect(
      rowsOf(
        typed(
          `Levothyroxine ${strength} tablet`,
          "Take 1 tablet daily",
          "Lisinopril 10 mg tablet",
          "Take 1 tablet daily",
        ),
      ).map(({ reading, doubt }) => [reading.values.strength, doubt ?? null]),
    ).toEqual([
      ["50 mcg", null],
      ["10 mg", null],
    ]);
  });

  it("takes who ordered it, after a pharmacy's slots, for the slot's own; any other word there is left over", () => {
    const page = (first: string, second: string) =>
      rowsOf(
        typed(
          "Lisinopril 10 mg tablet",
          "Take 1 tablet daily",
          `Qty 90   Refills 3   ${first}`,
          "Metformin 500 mg tablet",
          "Take 1 tablet twice daily",
          `Qty 180   Refills 1   ${second}`,
        ),
      ).map(({ doubt }) => doubt ?? null);
    expect(page("Dr. A. Nobody", "DR T LARK MD")).toEqual([null, null]);
    // Said of the medicine, or naming another: no name.
    expect(page("Dr. said to cut it", "Dr. Lark")).not.toContain(null);
    expect(page("Dr. Lark Warfarin", "Dr. Lark")).not.toContain(null);
    expect(page("Dr. A. Nobody", "Dr. Lark stopped it")).not.toContain(null);
  });

  it("takes a line about the supply for the page's own, and one about handling for the end of the directions", () => {
    const read = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt }) => [reading.values.directions, doubt ?? null]);
    expect(
      read(
        "Lisinopril 10 mg - 1 tablet daily",
        "No refills",
        "Bottle expires 06/2027",
        "Metformin 500 mg - 1 tablet with each meal. Sin resurtidos.",
        "Exp 06/2027",
      ),
    ).toEqual([
      ["1 tablet daily", null],
      ["1 tablet with each meal.", null],
    ]);
    expect(
      read(
        "Lisinopril 10 mg tablet",
        "Take 1 tablet daily",
        "Do not crush or chew",
        "Metformin 500 mg - 1 tableta con cada comida",
        "No triturar",
      ),
    ).toEqual([
      ["Take 1 tablet daily Do not crush or chew", null],
      ["1 tableta con cada comida No triturar", null],
    ]);
    // Said after the directions on the medicine's own line, or as a day to throw the bottle out.
    expect(
      read(
        "Lisinopril 10 mg: 2 tablets twice daily. Do not crush.",
        "Discard after 01/21/27",
        "Metformin 500 mg: 1 tablet daily",
      ),
    ).toEqual([
      ["2 tablets twice daily. Do not crush", null],
      ["1 tablet daily", null],
    ]);
    // A line that says more than that is still unread.
    expect(
      read(
        "Lisinopril 10 mg - 1 tablet daily",
        "No refills until she sees him",
        "Metformin 500 mg - 1 daily",
      ),
    ).not.toContainEqual(["1 tablet daily", null]);
  });

  it('reads "copied off the bottles" as no word of stopping, and "off these now" as one', () => {
    const under = (title: string) =>
      rowsOf(typed(title, "Lisinopril 10 mg - 1 tablet daily", "Metformin 500 mg - 1 tablet daily")).map(
        ({ doubt }) => doubt ?? null,
      );
    // The title is still a line nothing read; the rows under it carry no doubt of their own for it.
    expect(under("what i copied off the bottles")).not.toContain("unsure");
    expect(under("she is off these now")).toEqual(["unsure", "unsure"]);
  });

  it("leaves no row of a medicine sure when the page speaks of it twice and one place is in doubt or gives no strength", () => {
    const read = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt, source }) => [
        reading.values.name,
        doubt ?? null,
        source,
      ]);
    const TABLE = [
      "Medicine\tStrength\tHow taken",
      "Lisinopril\t10 mg\t1 tablet daily",
      "Warfarin\t5 mg\t1 tablet every evening",
      "Metformin\t500 mg\t1 tablet twice daily",
    ];
    const paused = read(...TABLE, "Warfarin: not again until after the surgery on 3/4");
    expect(paused.map(([name, doubt]) => [name, doubt])).toEqual([
      ["Lisinopril", null],
      ["Warfarin", "unsure"],
      ["Metformin", null],
      ["Warfarin", "unsure"],
    ]);
    // Each shows what the other place says, beside its own line.
    expect(paused[1]![2]).toContain("not again until after the surgery");
    expect(paused[3]![2]).toContain("1 tablet every evening");
    // A brand and its generic are one medicine.
    expect(
      read(...TABLE, "Coumadin: not again until after the surgery on 3/4").map(([name, doubt]) => [
        name,
        doubt,
      ]),
    ).toEqual([
      ["Lisinopril", null],
      ["Warfarin", "unsure"],
      ["Metformin", null],
      ["Coumadin", "unsure"],
    ]);
    // A second mention with no strength is doubt enough, however plain it reads.
    expect(read(...TABLE, "Warfarin - 1 tablet daily").map(([, doubt]) => doubt)).toEqual([
      null,
      "unsure",
      null,
      "unsure",
    ]);
    // A dose that changed: the old strength stopped, the new one a row whole, stays as read.
    expect(
      read(
        "Medicine\tStrength\tHow taken\tStatus",
        "Warfarin\t3 mg\t1 tablet every evening\tActive",
        "Warfarin\t5 mg\t1 tablet every evening\tDiscontinued",
        "Metformin\t500 mg\t1 tablet twice daily\tActive",
      ).map(([, doubt]) => doubt),
    ).toEqual([null, "stopped", null]);
    // Two strengths of one medicine, neither called stopped: both wait, and who takes both ticks both.
    expect(read(...TABLE, "Warfarin\t2 mg\t1 tablet on Sundays").map(([, doubt]) => doubt)).toEqual([
      null,
      "unsure",
      null,
      "unsure",
    ]);
    // A brand under the table that lists its generic, with other words of how.
    expect(read(...TABLE, "Coumadin 5 mg at bedtime").map(([, doubt]) => doubt)).toEqual([
      null,
      "unsure",
      null,
      "unsure",
    ]);
    // Said twice and alike: one row, as read.
    expect(
      read(...TABLE, "Warfarin 5 mg - 1 tablet every evening").map(([name, doubt]) => [name, doubt]),
    ).toEqual([
      ["Lisinopril", null],
      ["Warfarin", null],
      ["Metformin", null],
    ]);
    // Alike in strength and directions, but another release or another form: two rows, and neither is sure.
    for (const other of [
      "Metformin ER 500 mg - 1 tablet twice daily",
      "Metformin 500 mg capsule - 1 tablet twice daily",
    ])
      expect(
        read(
          "Lisinopril 10 mg - 1 tablet daily",
          "Metformin 500 mg tablet - 1 tablet twice daily",
          other,
        ).map(([, doubt]) => doubt),
      ).toEqual([null, "unsure", "unsure"]);
  });

  it("leaves every row unticked, with no tap to wave it off, where a line holds a name no row pairs with", () => {
    // A brand the list doesn't know: nothing says which row it speaks of, so the whole page waits.
    for (const said of [
      "Jantoven: not again until after the surgery on 3/4",
      "Jantoven: hold until the dentist says so",
      "Jantoven - paused for now",
      "Jantoven: skip the week of the surgery",
    ]) {
      const rows = rowsOf(
        typed("Lisinopril 10 mg - 1 tablet daily", "Warfarin 5 mg - 1 tablet every evening", said),
      );
      expect(rows.map((row) => row.doubt ?? null)).not.toContain(null);
      expect(rows.map((row) => row.why?.kind)).not.toContain("aside");
      expect(rows.some((row) => row.why?.lines.includes(said))).toBe(true);
    }
  });

  it("reads the medicines under a visit summary's title, and holds no row for a phone line or a bare notes label", () => {
    const ROWS = ["Lisinopril 10 mg - 1 tablet daily", "Metformin 500 mg - 1 tablet twice daily"];
    const doubts = (...lines: string[]) => rowsOf(typed(...lines)).map((row) => row.doubt ?? null);
    const kinds = (...lines: string[]) => rowsOf(typed(...lines)).map((row) => row.why?.kind ?? null);
    // The title is the page's, not a part that lists visits.
    expect(doubts("Visit Summary", ...ROWS)).toEqual([null, null]);
    expect(doubts("Visits", "3/4 Dr. Ann Nobody", "Lisinopril 10 mg - 1 tablet daily")).toEqual([]);
    // How to reach someone, whatever its words, where they name, point at and change nothing.
    expect(doubts(...ROWS, "Questions? Call the discharge nurse at 555-555-0142")).toEqual([null, null]);
    // A place's name over the list is a word nobody knows: the page waits.
    expect(doubts("Corner Pharmacy (555) 555-0142", ...ROWS)).toEqual(["page", "page"]);
    expect(doubts(...ROWS, "Call 555-555-0142 before the next dose of warfarin")).not.toContain(null);
    expect(doubts(...ROWS, "Dr. Nobody 555-555-0142 said to stop the top one")).not.toContain(null);
    expect(doubts(...ROWS, "Questions about your medicines? Call us at 555-555-0142")).toEqual([null, null]);
    expect(doubts(...ROWS, "Questions about the stopped one? Call us at 555-555-0142")).not.toContain(null);
    expect(doubts(...ROWS, "For questions call 555-555-0142")).toEqual([null, null]);
    expect(doubts(...ROWS, "Si tiene preguntas, llame al 555-555-0142")).toEqual([null, null]);
    // A foot that says when the next visit is and with whom.
    expect(doubts(...ROWS, "Next appointment: March 4 at 2 pm with Dr. Sato (555) 555-0142")).toEqual([
      null,
      null,
    ]);
    expect(doubts(...ROWS, "Next appointment 3/4 with Dr. Sato about stopping the second")).not.toContain(
      null,
    );
    // "Notes:" says nothing itself: the remark under it is what is weighed.
    expect(kinds(...ROWS, "Notes:", "The dog goes to the neighbor on Friday")).toEqual(["aside", "aside"]);
    expect(kinds(...ROWS, "Notes:", "She gave up the bottom one")).not.toContain("aside");
    expect(doubts(...ROWS, "Notes:", "She gave up the bottom one")).not.toContain(null);
  });

  it("reads a line that gives a brand and its generic, one of them in brackets, as the one medicine", () => {
    const names = drugNames(["Insulin glargine (Lantus, Toujeo)", "Metformin (Glucophage)"]);
    const both = medicationListTarget({
      matchName: (text) => matchDrug(text, names),
      nearestNames: (text) => nearestDrugs(text, names),
      nearName: (text) => nearDrug(text, names),
      genericOf: (name) => genericOfDrug(name, names),
      passes: [],
      now: () => new Date("2026-12-23T18:00:00Z"),
    });
    for (const line of [
      "Insulin glargine [Lantus] 100 units/mL - 10 units at bedtime",
      "Lantus [insulin glargine] 100 units/mL - 10 units at bedtime",
      "Lantus (insulin glargine) 100 units/mL - 10 units at bedtime",
    ]) {
      const rows = both.readRows({
        lines: level(typed(line, "Metformin 500 mg - 1 tablet twice daily")),
        barcodes: [],
      });
      expect(
        rows.map((row) => [row.reading.values.name, row.reading.values.strength, row.doubt ?? null]),
        line,
      ).toEqual([
        [expect.stringMatching(/^(?:Insulin glargine|Lantus)$/), "100 units/mL", null],
        ["Metformin", "500 mg", null],
      ]);
    }
  });

  it("offers no wave for a line that holds a name the list knows, and none ticks a medicine said twice", () => {
    const rows = (...lines: string[]) => rowsOf(typed(...lines));
    // Another language's spelling of a listed name, anywhere in the line.
    const sent = rows(
      "Lisinopril 10 mg - 1 tableta al día",
      "Metformina 500 mg - 1 tableta dos veces al día",
      "La mandaron a casa sin el Amlodipino porque se le hincharon los tobillos",
    );
    expect(sent.map((row) => row.doubt ?? null)).not.toContain(null);
    expect(sent.map((row) => row.why?.kind)).not.toContain("aside");
    // The innocent line's wave is the other rows' only: the medicine said twice waits on its own doubt.
    const twice = rows(
      "Lisinopril 10 mg - 1 tablet daily",
      "Metformin 500 mg - 1 tablet twice daily",
      "Lisinopril 10 mg - 2 tablets at night",
      "The cat's food is in the hall cupboard",
    );
    expect(twice.map((row) => [row.reading.values.name, row.doubt, row.why?.kind])).toEqual([
      ["Lisinopril", "unsure", "aside"],
      ["Metformin", "page", "aside"],
      ["Lisinopril", "unsure", "aside"],
    ]);
  });

  it("offers a wave only for a line proved innocent: no word written large inside it, no bottle", () => {
    const ROWS = ["Lisinopril 10 mg - 1 tablet daily", "Metformin 500 mg - 1 tablet twice daily"];
    const kinds = (line: string) =>
      rowsOf(typed(...ROWS, line)).map((row) => row.why?.kind ?? row.doubt ?? null);
    // A name no list has, written large inside a sentence.
    for (const line of [
      "Dr. Amari told us on Tuesday that the little pink Norbexil has served its purpose",
      "The empty bottle goes back to the shop",
      "ASK ABOUT THE PINK ONES",
    ]) {
      expect(kinds(line), line).not.toContain("aside");
      expect(kinds(line), line).not.toContain(null);
    }
    // A person after a title, a day, a month, who the note is for: none names a medicine.
    for (const line of [
      "Thank you to nurse Ann for everything",
      "The dog goes to Aunt Rosa on Friday",
      "Love you, Mum",
      "El pan dulce es para los nietos",
    ])
      expect(kinds(line), line).toEqual(["aside", "aside"]);
  });

  it("leaves a row for a look where its directions hold another medicine, or a sentence that is no direction", () => {
    const second = (line: string) =>
      rowsOf(typed("Lisinopril 10 mg - 1 tablet daily", line))[1]?.doubt ?? null;
    expect(second("Omeprazole 20 mg - 1 capsule before breakfast with the furosemide")).toBe("unsure");
    expect(second("Omeprazole 20 mg - 1 capsule before breakfast. Ask Sam about the rest.")).not.toBeNull();
    // A caution or more of how it is taken is the directions' own.
    expect(second("Omeprazole 20 mg - 1 capsule before breakfast. Do not crush.")).toBeNull();
    expect(second("Omeprazole 20 mg - 1 capsule before breakfast. Take with water.")).toBeNull();
    expect(
      second("Loperamide 2 mg - 2 capsules after first loose stool, then 1 after each, max 8 a day"),
    ).toBeNull();
  });

  it("offers no wave for a line that says how some medicine is taken", () => {
    // The line is a medicine's own, lost from its row: waved off, the page's other rows would tick without it.
    const rows = rowsOf(
      typed(
        "Lisinopril 10 mg tablet",
        "Take 1 tablet daily",
        "Polyethylene glycol 17 g packet",
        "Stir 1 packet in water once daily",
      ),
    );
    expect(rows.map((row) => row.doubt ?? null)).not.toContain(null);
    expect(rows.map((row) => row.why?.kind)).not.toContain("aside");
    // By its shape, whatever verb opens it: how often, when, or an amount.
    for (const line of [
      "Shake 1 packet in water once daily",
      "Stir into water once daily",
      "Revolver cada 8 horas",
    ]) {
      const under = rowsOf(
        typed("Lisinopril 10 mg tablet", "Take 1 tablet daily", "Metformin 500 mg tablet", line),
      );
      expect(
        under.map((row) => row.why?.kind),
        line,
      ).not.toContain("aside");
      expect(
        under.map((row) => row.doubt ?? null),
        line,
      ).not.toContain(null);
    }
    // A salt or a release word on the generic's row: still the brand's medicine.
    expect(
      rowsOf(
        typed(
          "Lisinopril 10 mg - 1 tablet daily",
          "Metformin ER 500 mg - 1 tablet daily",
          "Glucophage 850 mg - 1 tablet at night",
        ),
      ).map((row) => row.doubt ?? null),
    ).toEqual([null, "unsure", "unsure"]);
  });

  it("reads a receipt's lines, a unit in Spanish and a brand in square brackets; a stroke's end is a strike", () => {
    const read = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt }) => [
        reading.values.name ?? reading.values.nameRead,
        reading.values.strength,
        doubt ?? null,
      ]);
    expect(read("RX 4410231 LISINOPRIL 10MG TAB QTY 30", "RX 4410232 METFORMIN 500MG TAB QTY 60")).toEqual([
      ["Lisinopril", "10 mg", null],
      ["Metformin", "500 mg", null],
    ]);
    expect(
      read(
        "Insulina glargina 100 unidades/mL - 10 unidades por la noche",
        "Metformin 500 mg - 1 tableta con cada comida",
      ),
    ).toEqual([
      ["Insulina glargina", "100 units/mL", null],
      ["Metformin", "500 mg", null],
    ]);
    expect(
      read("Lisinopril [Zestril] 10 mg - 1 tablet daily", "Metformin [Glucophage] 500 mg - 1 tablet daily"),
    ).toEqual([
      ["Lisinopril", "10 mg", null],
      ["Metformin", "500 mg", null],
    ]);
    // A word of state in the brand's place is no brand.
    expect(
      read("Lisinopril [Zestril] 10 mg - 1 tablet daily", "Metformin [Stopped] 500 mg - 1 tablet daily").map(
        ([, , doubt]) => doubt,
      ),
    ).not.toContain(null);
    expect(read("Lisinopril 10 mg 1 daily~", "Metformin 500 mg 1 daily").map(([, , doubt]) => doubt)).toEqual(
      ["unsure", "page"],
    );
  });

  it("fills what stands after a medicine's colon as how it is taken, and for a look where it opens as no rule knows", () => {
    const read = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading, doubt }) => [
        reading.values.name ?? reading.values.nameRead,
        reading.values.directions,
        doubt ?? null,
      ]);
    // Words no list of directions has don't blank them. What follows "until" ends on no word directions end
    // on, so whether it is all of it nobody knows: filled, and for a look.
    expect(
      read(
        "Lisinopril 10 mg: 1 tablet daily until the bottle is empty",
        "Metformin 500 mg: 1 tablet at night",
      ),
    ).toEqual([
      ["Lisinopril", "1 tablet daily until the bottle is empty", "unsure"],
      ["Metformin", "1 tablet at night", null],
    ]);
    // Told in a sentence, it is filled as read and never sure: it may say the medicine was given up.
    expect(
      read("Warfarin 5 mg - she gave up taking 1 tablet daily", "Metformin 500 mg: 1 tablet at night"),
    ).toEqual([
      ["Warfarin", "she gave up taking 1 tablet daily", "unsure"],
      ["Metformin", "1 tablet at night", null],
    ]);
    // A warning after the directions hides no medicine, whatever its name; nor does a joining word in a name.
    expect(
      read(
        "Zorbitrate 0.5 mg: 1 tablet at night. Do not drive after it.",
        "Carbonato de calcio 500 mg - 1 tableta con la comida",
        "Metformin 500 mg: 1 tablet at night",
      ).map(([name]) => name),
    ).toEqual(["Zorbitrate", "Carbonato de calcio", "Metformin"]);
  });

  it("takes a listed name as Spanish ends it for that name, with no doubt: the ending is no misreading", () => {
    expect(
      rowsOf(
        typed(
          "Metformina 500 mg - 1 tableta con cada comida",
          "Atorvastatina 40 mg - 1 tableta por la noche",
          "Levotiroxina 50 mcg - 1 tableta en ayunas",
          "Amlodipino 10 mg - 1 tableta al día",
        ),
      ).map(({ reading, doubt }) => [reading.values.name, doubt ?? null]),
    ).toEqual([
      ["Metformin", null],
      ["Atorvastatin", null],
      ["Levothyroxine", null],
      ["Amlodipine", null],
    ]);
    // With its accent, a letter not doubled, and the unit as Spanish writes it.
    expect(
      rowsOf(
        typed(
          "Losartán 50 mg - 1 tableta cada mañana",
          "Penicilina 500 mg - 1 tableta cada 12 horas",
          "Aspirina 100 UI - 2 gotas al día",
        ),
      ).map(({ reading, doubt }) => [reading.values.name, reading.values.strength, doubt ?? null]),
    ).toEqual([
      ["Losartan", "50 mg", null],
      ["Penicillin", "500 mg", null],
      ["Aspirin", "100 IU", null],
    ]);
    // The word the page printed is kept beside the listed name, and beside no name printed as listed.
    expect(
      rowsOf(
        typed("Metformina 500 mg - 1 tableta cada mañana", "Lisinopril 10 mg - 1 tableta cada mañana"),
      ).map(({ reading }) => [reading.values.name, reading.values.nameRead]),
    ).toEqual([
      ["Metformin", "Metformina"],
      ["Lisinopril", undefined],
    ]);
    // A letter off that no language's ending explains is still the name's doubt.
    expect(
      rowsOf(
        typed("Metfornin 500 mg - 1 tablet with each meal", "Atorvastatin 40 mg - 1 tablet at night"),
      ).map(({ reading, doubt }) => [reading.values.name, reading.unsure, doubt ?? null]),
    ).toEqual([
      ["Metformin", ["name"], "unsure"],
      ["Atorvastatin", [], null],
    ]);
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
      // The medicine straight under directions that break off may be their end: it waits too.
      "Metformin unsure",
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

  it("names the name as the doubt of a row whose name was set right from a near spelling", () => {
    expect(
      rowsOf(
        typed(
          "Amlodipne 5 mg tablet",
          "Take 1 tablet daily, for shortness of breath",
          "Metformin 500 mg tablet",
          "Take 1 tablet twice daily",
        ),
      ).map(({ reading: { values, unsure }, doubt, byField }) =>
        [
          values.name,
          values.reason ?? "-",
          doubt ?? "sure",
          unsure.join("+"),
          byField ? "by field" : "",
        ].join(" | "),
      ),
    ).toEqual(["Amlodipine | shortness of breath | unsure | name | by field", "Metformin | - | sure |  | "]);
  });

  it("takes a listed name in brackets after the name as its other name, and any other word there as doubt", () => {
    expect(
      rowsOf(
        typed(
          "Zestril (lisinopril) 10 mg tablet",
          "Instructions: Take 1 tablet by mouth every morning.",
          "Prescribed by: Tessa Example, PA-C",
          "Glucophage (dropped) 500 mg tablet",
          "Instructions: Take 1 tablet by mouth twice daily.",
        ),
      ).map(({ reading: { values }, doubt }) =>
        [values.name ?? values.nameRead, doubt ?? "sure"].join(" | "),
      ),
    ).toEqual(["Zestril | sure", "Glucophage (dropped) | unsure"]);
  });

  describe("a layout whose labels and leads are its own", () => {
    const read = (lines: readonly ScanLine[]) =>
      rowsOf(lines).map(({ reading: { values }, doubt }) =>
        [values.name ?? values.nameRead, values.strength, values.directions ?? "-", doubt ?? "sure"].join(
          " | ",
        ),
      );
    it.each([
      [
        "letters before each medicine",
        typed("Medication list", "a. Lisinopril 10 mg tab, 1 po qd", "b. Metformin 500 mg tab, 1 po bid"),
        ["Lisinopril | 10 mg | 1 po qd | sure", "Metformin | 500 mg | 1 po bid | sure"],
      ],
      [
        "labels set off by a gap",
        typed(
          "MEDICATION LIST",
          "DRUG    Lisinopril 10 mg tablet",
          "USE     1 tablet every 12 hours",
          "DRUG    Metformin 500 mg tablet",
          "USE     1 tablet at bedtime",
        ),
        [
          "Lisinopril | 10 mg | 1 tablet every 12 hours | sure",
          "Metformin | 500 mg | 1 tablet at bedtime | sure",
        ],
      ],
      [
        "a numbered label and lines of marks between entries",
        typed(
          "Script 1: Lisinopril 10 mg tablet",
          "Instructions: Take one tablet twice a day with food",
          "==========",
          "Med name  Albuterol 90 mcg inhaler",
          "Directions  2 puffs every morning",
          "==========",
        ),
        [
          "Lisinopril | 10 mg | Take one tablet twice a day with food | sure",
          "Albuterol | 90 mcg | 2 puffs every morning | sure",
        ],
      ],
      [
        "labels that ask",
        typed(
          "Mom's medicines",
          "What? Lisinopril 10 mg",
          "When? every 8 hours if queasy",
          "What? Metformin 500 mg",
          "When? at night",
        ),
        // A condition at the end ("if …") may go on: it waits, and so does the medicine straight under it.
        ["Lisinopril | 10 mg | every 8 hours if queasy | unsure", "Metformin | 500 mg | at night | unsure"],
      ],
      [
        "the time as a table's first column",
        [
          at(0, 0, "Time"),
          at(170, 0, "Medicine"),
          at(450, 0, "What to give"),
          at(0, 1, "8 am"),
          at(170, 1, "Lisinopril 10 mg"),
          at(450, 1, "1 tablet"),
          at(0, 2, "12 noon"),
          at(170, 2, "Metformin 500 mg"),
          at(450, 2, "2 tablets with lunch"),
        ],
        [
          "Lisinopril | 10 mg | 8 am 1 tablet | sure",
          "Metformin | 500 mg | 12 noon 2 tablets with lunch | sure",
        ],
      ],
      [
        "a till receipt's numbered lines",
        typed(
          "** PRESCRIPTIONS **",
          "RX# 4410021  LISINOPRIL 10 MG TAB",
          "  TAKE 1 TABLET EVERY 12 HOURS",
          "  QTY 20            COPAY   $4.00",
          "RX# 4410022  METFORMIN 500 MG TAB",
          "  TAKE 2 TABLETS DAILY FOR 5 DAYS",
          "  QTY 10            COPAY   $2.15",
          "TOTAL                        $6.15",
        ),
        [
          "Lisinopril | 10 mg | TAKE 1 TABLET EVERY 12 HOURS | sure",
          "Metformin | 500 mg | TAKE 2 TABLETS DAILY FOR 5 DAYS | sure",
        ],
      ],
      // A name over the list is no word the rules know: the rows read as they do under a plain title, and wait.
      [
        "labels set off by a gap, under a practice's name",
        typed(
          "Example Rheumatology",
          "DRUG    Lisinopril 10 mg tablet",
          "USE     1 tablet every 12 hours",
          "DRUG    Metformin 500 mg tablet",
          "USE     1 tablet at bedtime",
        ),
        [
          "Lisinopril | 10 mg | 1 tablet every 12 hours | page",
          "Metformin | 500 mg | 1 tablet at bedtime | page",
        ],
      ],
      [
        "a till receipt's numbered lines, under the pharmacy's name",
        typed(
          "** EXAMPLE CORNER PHARMACY **",
          "RX# 4410021  LISINOPRIL 10 MG TAB",
          "  TAKE 1 TABLET EVERY 12 HOURS",
          "  QTY 20            COPAY   $4.00",
          "RX# 4410022  METFORMIN 500 MG TAB",
          "  TAKE 2 TABLETS DAILY FOR 5 DAYS",
          "  QTY 10            COPAY   $2.15",
          "TOTAL                        $6.15",
        ),
        [
          "Lisinopril | 10 mg | TAKE 1 TABLET EVERY 12 HOURS | page",
          "Metformin | 500 mg | TAKE 2 TABLETS DAILY FOR 5 DAYS | page",
        ],
      ],
      [
        "the day before each medicine",
        typed(
          "Dad's medications",
          "Mondays: lisinopril 10 mg, six small tablets",
          "Daily: metformin 500 mg, one tablet with breakfast",
        ),
        [
          "Lisinopril | 10 mg | Mondays six small tablets | sure",
          "Metformin | 500 mg | Daily one tablet with breakfast | sure",
        ],
      ],
    ])("reads %s", (_, lines, rows) => {
      expect(read(lines)).toEqual(rows);
    });

    it("reads Spanish hours as how it is taken, and no LA after the name from a small word", () => {
      expect(
        read(
          typed(
            "Lisinopril 10 mg: 1 tableta en la noche.",
            "Medicamento: Losartan 50 mg",
            "Indicaciones: una tableta cada 12 horas",
          ),
        ),
      ).toEqual([
        "Lisinopril | 10 mg | 1 tableta en la noche. | sure",
        "Losartan | 50 mg | una tableta cada 12 horas | sure",
      ]);
    });

    it("ticks no row whose label holds a stop in place of how it is taken", () => {
      const sure = (...lines: string[]) =>
        read(typed(...lines))
          .filter((row) => row.endsWith("| sure"))
          .map((row) => row.split(" | ")[0]);
      expect(
        sure(
          "What? Lisinopril 10 mg",
          "When? every morning",
          "What? Metformin 500 mg",
          "When? never, she gave it up",
          "What? Losartan 50 mg",
          "When? not anymore",
        ),
      ).toEqual(["Lisinopril"]);
      expect(
        sure(
          "DRUG    Lisinopril 10 mg tablet",
          "USE     1 tablet every 12 hours",
          "DRUG    Metformin 500 mg tablet",
          "USE     none since March",
        ),
      ).toEqual(["Lisinopril"]);
      expect(
        sure(
          "RX# 4410021  LISINOPRIL 10 MG TAB",
          "  TAKE 1 TABLET EVERY 12 HOURS",
          "RX# 4410022  METFORMIN 500 MG TAB",
          "  RETURNED TO STOCK",
          "==== the one above was thrown out ====",
        ),
      ).toEqual([]);
    });
  });

  it("keeps the days of the week a medicine is taken on in its directions", () => {
    expect(
      rowsOf(
        typed(
          "Lisinopril 10 mg tablet - 1 tablet daily Monday-Friday",
          "Metformin 500 mg tablet - 1 tablet twice daily Mon, Wed, Fri",
          "Sertraline 50 mg tablet 1 daily lunes a viernes",
        ),
      ).map(({ reading: { values } }) => [values.directions, values.reason ?? "-"].join(" | ")),
    ).toEqual([
      "1 tablet daily Monday-Friday | -",
      "1 tablet twice daily Mon, Wed, Fri | -",
      "1 daily lunes a viernes | -",
    ]);
  });

  it("keeps what a medicine is for out of its directions, in a value of its own", () => {
    const of = (...lines: string[]) =>
      rowsOf(typed(...lines)).map(({ reading: { values, unsure }, doubt, byField }) =>
        [values.directions, values.reason, doubt, unsure.join("+"), byField && "by field"]
          .filter(Boolean)
          .join(" | "),
      );
    // Under its own label on a line under its medicine, the page proves what it is. After "for" where a mark
    // sets it off, a few plain words are read as printed and cost no look.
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
      "Take 1 tablet twice daily with meals | diabetes",
      "Take 1 tablet daily | la presión",
    ]);
    // A reason the page names that is no plain one by its shape is for the person's look, and one that may say a
    // state is no reason: a number, a sentence, a word that tells a story.
    expect(
      of(
        "Lisinopril 10 mg tablet - Take 1 tablet daily, for weakness of the left arm",
        "Metformin 500 mg tablet - Take 1 tablet daily (for now)",
        "Losartan 50 mg tablet - Take 1 tablet daily, for type 2 diabetes",
        "Sertraline 50 mg tablet - Take 1 tablet daily (for paused)",
      ),
    ).toEqual([
      "Take 1 tablet daily | weakness of the left arm | unsure | reason",
      "Take 1 tablet daily | now | unsure | reason",
      "Take 1 tablet daily, for type 2 diabetes | page",
      "Take 1 tablet daily - for paused | unsure | directions",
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
      "1 daily | mood | unsure | directions+reason",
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

  it("takes what a medicine is for out of the directions when it is said before them", () => {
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
    ).toEqual(["one in the morning | blood pressure | sure |  | ", "one twice a day | - | sure |  | "]);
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
    ])
      expect(doubts(how), how).toEqual(["2.5 mg unsure strength"]);
    // Two doses with no time of their own are a question of the directions too.
    expect(doubts("Take 1 tablet daily for 5 days then 2 daily")).toEqual([
      "2.5 mg unsure strength,directions",
    ]);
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

  // The long list of names is dear to look through, and a camera asks for a read every few moments.
  it("asks the lists about each word once a read, however many rules want to know", () => {
    const asked: string[] = [];
    const counting = medicationListTarget({
      matchName: (text) => matchDrug(text, NAMES),
      nearestNames: (text) => nearestDrugs(text, NAMES),
      nearName: (text) => (asked.push(text), nearDrug(text, NAMES)),
      genericOf: (name) => genericOfDrug(name, NAMES),
      passes: [],
      now: () => new Date("2026-12-23T18:00:00Z"),
    });
    const lines = typed(
      "Medication List",
      "Lisinoprl 10 mg tablet",
      "Take 1 tablet daily",
      "Metfornin 500 mg tablet",
      "Take 1 tablet twice daily",
      "alternate with 2 tablets",
    );
    counting.readRows({ lines: level(lines), barcodes: [] });
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.length).toBe(new Set(asked).size);
  });
});

describe("a line that gave no row and looks like a medicine", () => {
  const names = (lines: readonly string[]) =>
    rowsOf(typed(...lines)).map(({ reading, doubt, source }) =>
      `${reading.values.name ?? "-"} ${doubt === "missed" ? `(missed: ${source})` : ""}`.trim(),
    );
  const matchName = (text: string) => matchDrug(text, NAMES);

  it("is offered after the read rows, with the listed name it says, and its line as its source", () => {
    expect(names([...TYPED_LIST, "also gabapentin"])).toEqual([
      "Aspirin",
      "Atorvastatin",
      "Gabapentin (missed: also gabapentin)",
    ]);
    // The read rows are what they are without it, in their order.
    const read = (lines: readonly string[]) =>
      asRead(typed(...lines)).filter(({ doubt }) => doubt !== "missed");
    expect(read([...TYPED_LIST, "also gabapentin"]).map(({ values }) => values)).toEqual(
      read(TYPED_LIST).map(({ values }) => values),
    );
  });

  it("is none for a note that names no medicine and says no strength, a heading, or a line under allergies", () => {
    for (const extra of [["Ask about the little white ones"], ["Page 1 of 2"], ["Allergies", "Penicillin"]])
      expect(names([...TYPED_LIST, ...extra]), extra.join(" / ")).toEqual(["Aspirin", "Atorvastatin"]);
  });

  it("holds a strength with no name, for the person to name; and is none for a name a row already has", () => {
    expect(missedRows(["the little white one 25 mg at night"], { matchName })).toEqual([
      {
        reading: { values: { strength: "25 mg" }, unsure: [] },
        source: "the little white one 25 mg at night",
        doubt: "missed",
      },
    ]);
    // Under a medicine's directions it is no part of them: offered as it is above the medicine.
    const under = (line: string) =>
      asRead(typed("Atorvastatin 20 mg tablet", "Take 1 tablet at bedtime", line)).map(
        ({ values, doubt }) => [values.directions, values.strength, doubt],
      );
    for (const line of [
      "the little white one 25 mg",
      "The blue pill 25 mg",
      "small white 25 mg",
      "la pastilla blanca 25 mg",
      "one blue pill 25 mg",
      "one blue pill 25 mg at night",
      "then one blue pill 25 mg at night",
      "una pastilla del corazón 25 mg",
    ])
      expect(under(line), line).toEqual([
        ["take 1 tablet at bedtime", "20 mg", "unsure"],
        [undefined, "25 mg", "missed"],
      ]);
    // A comma at the end of the directions leaves nothing open.
    const comma = asRead(
      typed("Atorvastatin 20 mg tablet", "Take 1 tablet at bedtime,", "the little white one 25 mg"),
    );
    expect(comma.map(({ doubt }) => doubt)).toEqual(["unsure", "missed"]);
    // One that says how it is taken goes on with them.
    expect(under("with the white one 5 mg")).toEqual([
      ["take 1 tablet at bedtime with the white one 5 mg", "20 mg", "unsure"],
    ]);
    // So does one that counts what is taken, or says how much of it.
    for (const line of [
      "dos tabletas de 20 mg por la noche",
      "una pastilla 25 mg por la noche",
      "one tablet 20 mg at bedtime",
      "and one small 25 mg tablet at noon",
      "then one small 25 mg tablet at noon",
      "luego dos tabletas de 20 mg por la noche",
      "la mitad de una tableta de 20 mg por la noche",
      "half of a tablet 20 mg at bedtime",
      "in small sips 25 mg",
    ])
      expect(under(line), line).toEqual([[`take 1 tablet at bedtime ${line}`, "20 mg", "unsure"]]);
    // So does any under a line that ends open.
    const open = asRead(typed("Atorvastatin 20 mg tablet", "Take 1 tablet daily with", "the white one 5 mg"));
    expect(open.map(({ values }) => values.directions)).toEqual([
      "take 1 tablet daily with the white one 5 mg",
    ]);
    const has = [{ reading: { values: { name: "Lisinopril" }, unsure: [] }, source: "Lisinopril 10 mg" }];
    expect(missedRows(["she takes the lisinopril with breakfast"], { matchName }, has)).toEqual([]);
    // Another strength of it may be another medication: offered.
    expect(missedRows(["lisinopril 20 mg, the old bottle"], { matchName }, has)).toHaveLength(1);
  });

  it("keeps the printed name of a medicine no list has, and takes no other words for one", () => {
    const nameRead = (line: string) => missedRows([line], { matchName })[0]!.reading.values.nameRead;
    expect(nameRead("Zentrafol XQ 20 mg cap (blue)")).toBe("Zentrafol XQ");
    for (const line of [
      "Zentrafol XQ capsule 20 mg (blue)",
      "Zentrafol XQ, oral cap 20 mg",
      "Zentrafol XQ - tablet 20 mg",
      "Zentrafol XQ,tablet 20 mg",
      "Zentrafol XQ/tab 20 mg",
    ])
      expect(nameRead(line), line).toBe("Zentrafol XQ");
    // A mark between two words is printed, and stays; a form's word after a hyphen is the name's.
    for (const name of ["Zentrafol / Quorvane", "Zentrafol / Zentra-Gel", "Zentrafol soft-gel"])
      expect(nameRead(`${name} 20 mg`), name).toBe(name);
    for (const line of [
      "The little white one 25 mg",
      "Stopped the Zentrafol 20 mg",
      "Dr. Nobody 20 mg",
      "Monday 20 mg",
      "Oral 20 mg",
      // A number inside may be part of the name: none is prefilled, rather than one the line doesn't say.
      "Zentrafol 70/30 100 units/mL",
      "Zentrafol 30 100 units/mL",
      "Take with 20 mg",
    ])
      expect(nameRead(line), line).toBeUndefined();
  });

  it("proves nothing of what the text is: a page is no more a medication list for it", () => {
    const proven = { reading: { values: { name: "Lisinopril", strength: "10 mg" }, unsure: [] }, source: "" };
    const missed = {
      reading: { values: { name: "Metformin", strength: "500 mg" }, unsure: [] },
      source: "",
      doubt: "missed" as const,
    };
    const page = { lines: [], genericOf: (name: string) => genericOfDrug(name, NAMES), label: () => ({}) };
    expect(weighList([proven, missed], page)).toBe(0);
    expect(weighList([proven, { ...missed, doubt: undefined }], page)).toBe(2);
  });
});
