import { describe, expect, it } from "vitest";
import { paperListsOf } from "./paperLists.fixture";
import { dosesOf } from "./paperMedicines";
import { paperOf } from "./paperTarget";
import { h, p, paper, PAPER_DRUGS, t, title } from "./papers.fixture";
import { TURNED_DRUGS } from "./papersTurned.fixture";
import { level } from "./scanText";

// The last gate: what a paper says elsewhere of a medicine, of its list or of its doses holds the rows it may mean.

const LISTS = paperListsOf([...PAPER_DRUGS, ...TURNED_DRUGS]);

const sureOf = (...pages: Parameters<typeof paper>[0]) =>
  paperOf({ lines: level(paper(pages)), barcodes: [] }, LISTS)
    .rows.filter(({ doubt }) => !doubt)
    .map(({ reading }) =>
      [reading.values.part, reading.values.name, ...dosesOf(reading)].filter(Boolean).join(" "),
    );

const TOP = [
  title("Discharge Instructions"),
  p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
];
const HOME = [
  h("Medicines to take at home"),
  t(
    ["Medicine", "Dose", "How to take"],
    ["losartan", "50 mg", "1 tablet daily"],
    ["furosemide", "40 mg", "1 tablet every morning"],
  ),
];
const GIVEN = [
  h("Medicines given during your stay"),
  p("cefepime 2 g IV 12/18/2026 9:00 PM", "ondansetron 4 mg IV 12/17/2026 8:00 AM"),
];
const DOSES = ["given Cefepime 2026-12-18T21:00", "given Ondansetron 2026-12-17T08:00"];

describe("what a sentence elsewhere does to the rows for home", () => {
  const withNote = (note: string) => sureOf([...TOP, ...HOME, h("Follow-up"), p(note)]);

  it.each([
    "Bring your medicine list to every visit.",
    "Do not stop taking these without talking to your doctor.",
    "If you received this in error, call 555-0100.",
    "Reyes Sample, Example Family Medicine",
  ])("leaves them as they are: %s", (note) => {
    expect(withNote(note)).toEqual(["home Losartan", "home Furosemide"]);
  });

  it.each([
    "You shouldn’t take losartan with this kidney injury.",
    "Losartan DC 12/19.",
    "Take losartan every other day.",
    "Begin losartan on 12/28 after your blood test.",
    "The losartan on this list belongs to your wife.",
    "Losartan gave you a bad cough and a swollen lip.",
    "El losartán le hizo daño a los riñones; consulte antes de tomarlo.",
  ])("holds the one it names: %s", (note) => {
    expect(withNote(note)).toEqual(["home Furosemide"]);
  });

  it.each([
    "The medicine list on this paper is out of date.",
    "The medicine list shows what you took before you came in.",
    "Please leave out the first medicine on your list for one week.",
    "Skip your water pill until Monday.",
    "Hold ARBs until your kidneys are checked.",
    "Ya no necesita la pastilla de la presión.",
  ])("holds every row where it may mean any: %s", (note) => {
    expect(withNote(note)).toEqual([]);
  });

  it("holds a row whose mark points at a note", () => {
    expect(
      sureOf([...TOP, h("Medicines to take at home"), p("losartan* 50 mg tablet, 1 tablet daily")]),
    ).toEqual([]);
  });
});

describe("what a sentence elsewhere does to the doses", () => {
  const withNote = (note: string) => sureOf([...TOP, ...GIVEN, h("Follow-up"), p(note)]);

  it("leaves them as they are where it says nothing of them", () => {
    expect(withNote("See your doctor in one week.")).toEqual(DOSES);
  });

  it("holds the one it names", () => {
    expect(withNote("Cefepime was never given; pharmacy did not have it.")).toEqual([DOSES[1]]);
  });

  it.each([
    "All doses above were charted on the wrong patient.",
    "Times shown are when the dose was due, not when it was given.",
    "Doses listed are orders.",
  ])("holds every dose: %s", (note) => {
    expect(withNote(note)).toEqual([]);
  });
});

describe("a heading printed again on the next page", () => {
  it("still stops what stands under it", () => {
    const stop = h("STOP taking these medicines");
    const last = paperOf(
      {
        lines: level(
          paper([
            [...TOP, stop, p("ibuprofen 600 mg tablet")],
            [stop, p("losartan 50 mg tablet, 1 tablet daily"), ...GIVEN],
          ]),
        ),
        barcodes: [],
      },
      LISTS,
    ).rows.find(({ reading }) => reading.values.name === "Losartan");
    expect(last?.doubt).toBe("stopped");
  });
});

describe("one dose, read from its own line", () => {
  const doses = (line: string) => sureOf([...TOP, h("Medicines given during your stay"), p(line)]);

  it.each([
    ["furosemide 40 mg IV 12/18/2026 9:15 P", ["given Furosemide 2026-12-18T21:15"]],
    ["furosemide 40 mg IV 18 dic 2026 9:15 de la noche", ["given Furosemide 2026-12-18T21:15"]],
    ["furosemide 40 mg IV 12/18/2026 9:00 PM - 9:30 PM", []],
    ["hydromorphone 2 mg/mL injection 0.5 mg IV 12/18/2026 9:00 PM", []],
    ["furosemide 40 mg IV 12/10/2026 9:00 PM", []],
  ])("%s", (line, sure) => {
    expect(doses(line)).toEqual(sure);
  });
});
