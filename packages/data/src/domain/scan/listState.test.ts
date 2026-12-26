import { describe, expect, it } from "vitest";
import { CORPUS } from "./corpus.fixture";
import { scorePages } from "./corpusScore";
import { drugNames, matchDrug, nearDrug, genericOfDrug, nearestDrugs } from "./drugMatch";
import { FRESH } from "./fresh.fixture";
import { HELDOUT } from "./heldout.fixture";
import { medicationPage } from "./medicationListRules";
import { medicationListTarget } from "./medicationListTarget";
import { PAGE_DRUGS, typed } from "./pages.fixture";
import { level, type ScanLine } from "./scanText";

const NAMES = drugNames(PAGE_DRUGS);
const lists = {
  matchName: (text: string) => matchDrug(text, NAMES),
  nearestNames: (text: string) => nearestDrugs(text, NAMES),
  genericOf: (name: string) => genericOfDrug(name, NAMES),
  nearName: (text: string) => nearDrug(text, NAMES),
};
const target = medicationListTarget({ ...lists, passes: [], now: () => new Date("2026-12-23T18:00:00Z") });
const sureOn = (...lines: string[]) =>
  target
    .readRows({ lines: level(typed(...lines)), barcodes: [] })
    .filter(({ doubt }) => !doubt)
    .map(({ reading }) => reading.values.name ?? reading.values.nameRead);

// A stopped medicine never opens ticked as current. Which row a word of state is meant of is beyond the rules,
// so a page that has one anywhere has no sure row; only a status column, every cell of it read, keeps the ticks
// of the rows it says are current.
describe("a page that speaks of state", () => {
  it("reads no stopped medicine of any made-up page as sure", () => {
    const sure = scorePages([...CORPUS, ...FRESH, ...HELDOUT], lists).flatMap((page) =>
      page.stoppedSure.map((name) => `${page.id}: ${name}`),
    );
    expect(sure).toEqual([]);
  });

  const statesOf = (...lines: string[]) =>
    target
      .readRows({ lines: level(typed(...lines)), barcodes: [] })
      .map(({ reading, doubt }) => `${reading.values.name}: ${doubt ?? "sure"}`);
  // A column that asks whether the medicine is held is answered the other way round from one that asks
  // whether it is taken: its yes is the stop.
  it.each([
    ["tabs", "On hold", "\t", "Yes", "No"],
    ["tabs, in short", "Held", "\t", "Y", "N"],
    ["gaps", "On hold", "    ", "Yes", "No"],
    ["gaps, another word", "Paused", "    ", "Y", "N"],
    ["Spanish", "Suspendido", "    ", "Sí", "No"],
  ])(
    "reads the yes of a column that asks whether a medicine is held as its stop: %s",
    (_, head, gap, yes, no) => {
      const line = (...cells: string[]) => cells.join(gap);
      expect(
        statesOf(
          line("Medication", "Strength", "Directions", head),
          line("Warfarin", "5 mg", "1 daily", yes),
          line("Lisinopril", "10 mg", "1 daily", no),
          line("Metformin", "500 mg", "1 twice daily", no),
        ),
      ).toEqual(["Warfarin: stopped", "Lisinopril: sure", "Metformin: sure"]);
    },
  );
  it("still reads the no of a column that asks whether a medicine is taken as its stop", () => {
    expect(
      statesOf(
        "Medication    Strength    Directions    Active",
        "Warfarin    5 mg    1 daily    No",
        "Lisinopril    10 mg    1 daily    Yes",
      ),
    ).toEqual(["Warfarin: stopped", "Lisinopril: sure"]);
  });

  const [NAME, DIRECTIONS, ...REST] = [
    "Lisinopril 10 mg tablet",
    "Take 1 tablet daily",
    "Metformin 500 mg tablet",
    "Take 1 tablet twice daily",
  ] as const;
  it.each([
    ["a state alone between entries", "Discontinued"],
    ["a heading nobody wrote down", "DC meds"],
    ["an order as a heading", "Do not take these medications"],
    ["a cross in a slot", "Refills: 0 ✗"],
    ["a word of an old list", "Old:"],
    ["a long heading under a medicine", "On hold until your surgeon says to restart:"],
    ["a range of days with no spaces", "Started: 1/5/2026-3/4/2026"],
    ["a state after a prescriber", "PRESCRIBED BY: DR LARK COMPLETED"],
    ["an ending in the directions", "Take 1 tablet daily - completed 3/4"],
    ["what replaced it", "REPLACED BY LOSARTAN 50 MG DAILY"],
    ["a sentence about the rows over it", "The first of these was stopped in March"],
    ["a line struck through", "~~Warfarin 5 mg tablet~~"],
    ["a section's heading in words no list has", "~ Not using anymore ~"],
    ["another such heading", "Ones the doctor took away"],
  ])("leaves no row of the page sure for %s", (_, line) => {
    expect(sureOn(NAME, DIRECTIONS, line, ...REST)).toEqual([]);
    // The same page without the line: both rows are sure.
    expect(sureOn(NAME, DIRECTIONS, ...REST)).toHaveLength(2);
  });

  it("keeps the ticks of the rows a status column says are current, only where every cell of it was read", () => {
    const table = [
      "Medication\tStrength\tDirections\tStatus",
      "Lisinopril\t10 mg\tTake 1 tablet daily\tActive",
      "Warfarin\t5 mg\tTake 1 tablet daily\tDiscontinued",
    ];
    const last = "Metformin\t500 mg\tTake 1 tablet twice daily\t";
    expect(sureOn(...table, `${last}Active`)).toEqual(["Lisinopril", "Metformin"]);
    expect(sureOn(...table, `${last}see note`)).toEqual([]);
    expect(sureOn(...table, last)).toEqual([]);
    // A word of state anywhere else on the page, and the column ties nothing.
    expect(sureOn(...table, `${last}Active`, "Old list, updated in March")).toEqual([]);
  });

  it.each(["ran out and not renewing", "came off in June", "doctor took him off"])(
    "leaves a row unsure whose directions end in a clause that says no way of taking: %s",
    (tail) => {
      expect(sureOn(`${NAME} take 1 tablet daily, ${tail}`, ...REST)).not.toContain("Lisinopril");
    },
  );
  it.each(["with food", "at bedtime", "as needed for pain", "2 in the morning", "con comida"])(
    "keeps a row sure whose directions go on after a comma: %s",
    (tail) => {
      expect(sureOn(`${NAME} take 1 tablet daily, ${tail}`, ...REST)).toEqual(["Lisinopril", "Metformin"]);
    },
  );

  it("leaves a row unsure with no directions among rows that have them, or with directions that end in a joining word", () => {
    const doubts = (...lines: string[]) =>
      target.readRows({ lines: typed(...lines), barcodes: [] }).map(({ doubt }) => doubt ?? "sure");
    expect(doubts("Lisinopril 10 mg tablet take 1 daily", "Metformin 500 mg tablet")).toEqual([
      "sure",
      "unsure",
    ]);
    expect(doubts("Lisinopril 10 mg tablet", "Metformin 500 mg tablet")).toEqual(["sure", "sure"]);
    expect(doubts("Lisinopril 10 mg tablet take 1 daily with a glass of water and")).toEqual(["unsure"]);
  });

  it("keeps a caution that names no state from unticking the page", () => {
    expect(
      // The medicine straight under it waits with it ("unless told to" may go on); the page keeps its ticks.
      sureOn(
        NAME,
        `${DIRECTIONS}. Do not take with potassium supplements unless told to`,
        ...REST,
        "Atorvastatin 20 mg tablet",
        "Take 1 tablet at bedtime",
      ),
    ).toContain("Atorvastatin");
  });
});

// The rule turned round (B-3561): a page keeps its ticks only when every line is taken whole by a row or is of a
// harmless kind. A line or a word that no row took may say anything of any row, in words no list will close.
describe("a page with a line or a word no row took", () => {
  const ROWS = [
    "Lisinopril 10 mg tablet",
    "Take 1 tablet daily",
    "Metformin 500 mg tablet",
    "Take 1 tablet daily",
  ];
  const whyOf = (...lines: string[]) =>
    target
      .readRows({ lines: level(typed(...lines)), barcodes: [] })
      .flatMap(({ doubt, why }) =>
        doubt === "page" && why ? [`${why.kind}: ${why.lines.join(" | ")}`] : [],
      );

  it.each([
    ["a sentence in words no list has, between medicines", "The top one she gave up in March"],
    ["a note after the last medicine", "Bring this page to every visit, please"],
    ["words beside a medicine that went into no value", "Lisinopril 10 mg tablet (in place of the losartan)"],
  ])("leaves no row of the page sure for %s", (_, line) => {
    const [name, directions, ...rest] = ROWS;
    const page = line.startsWith("Lisinopril")
      ? [line, directions!, ...rest]
      : [name!, directions!, line, ...rest];
    expect(sureOn(...page)).toEqual([]);
    expect(sureOn(...ROWS)).toHaveLength(2);
  });

  it.each([
    ["a title over the first medicine", ["My mother's medicines, winter", ...ROWS]],
    ["a heading the rules know", ["Current medications", ...ROWS]],
    ["a page number", [...ROWS, "Page 1 of 2"]],
    ["a phone number", [...ROWS, "Pharmacy 555-555-0142"]],
    ["an address", [...ROWS, "100 Example St", "Springfield, EX 00000"]],
    [
      "a form's word or a number that went into no value",
      [ROWS[0]!, ROWS[1]!, "Metformin 500 mg oral tablet", ROWS[3]!],
    ],
  ])("keeps the page's ticks past %s", (_, lines) => {
    expect(sureOn(...lines)).toContain("Lisinopril");
  });

  // A harmless kind is harmless whole: words about another row beside a foot, a number or an address untick.
  it.each([
    ["a foot's day", "Printed on 3/4 - the bottom one he gave up"],
    ["who printed it", "Printed by Sam, the next one he gave up"],
    ["a receipt's thanks", "Thank you for taking the bottom one away"],
    ["a phone number", "555-555-0142 says the bottom one he gave up"],
    ["an address", "12 Example St, where he gave up the bottom one"],
    ["the next visit", "Next visit 3/4, the bottom one he gave up"],
    ["a line all in capitals", "CALL 555-555-0142 HE GAVE UP THE BOTTOM ONE"],
    // Words written large are no names where no name belongs, and a medicine's name never is one.
    ["a medicine named after the day", "Next visit 3/4 Metformin Gone"],
    ["capitals after the day", "Next Visit 3/4 No More Metformin"],
    ["an order after the day", "Next visit 3/4 Skip Metformin"],
    ["a medicine after who printed it", "Printed by Sam, Metformin Gone"],
    ["a medicine after the day it was printed", "Printed by Sam Sample 12/20/2026 Metformin Gone"],
    ["capitals after a day", "Printed on 3/4 Bottom One Dropped"],
    ["a medicine beside a phone number", "Dr. Sato 555-555-0142 Metformin Gone"],
    // A word that may say a state is no name, even where a name belongs.
    ["a state after a doctor's name", "Next visit 3/4 Dr. Sato Gone"],
    ["a state in a provider's place", "Next visit 3/4 Provider: Dropped Third"],
    ["a state after an initial", "Next visit 3/4 W. Dropped"],
    ["a slip's last line that goes on", "Keep this slip for your records, the bottom one he binned"],
    ["whom to call about a row", "Call the nurse, the second went 555-555-0142"],
    ["a sentence with a number at its end", "Call the nurse about what went 555-555-0142"],
    ["a signing that goes on", "Electronically signed 12/19/2026 after he binned the bottom one"],
    // In small letters, joined to the directions over it or not.
    ["a foot in small letters", "printed on 3/4 - the bottom one he gave up"],
    ["a line that goes on", "and the bottom one he gave up"],
    ["a line that goes on with", "with the bottom one given up"],
  ])("leaves no row of the page sure for other words beside %s", (_, line) => {
    expect(sureOn(...ROWS, line)).toEqual([]);
    expect(sureOn(ROWS[0]!, ROWS[1]!, line, ROWS[2]!, ROWS[3]!)).toEqual([]);
  });

  it("leaves no row sure under a first line that tells a story or names a medicine, short as a title is", () => {
    expect(sureOn("The bottom one he gave up in March", ...ROWS)).toEqual([]);
    expect(sureOn("Metformin is finished with", ...ROWS)).toEqual([]);
    // It points at a row by its place or number, in words that say no state themselves.
    expect(sureOn("Ignore the third entry", ...ROWS)).toEqual([]);
    expect(sureOn("My mother's medicines, winter", ...ROWS)).toHaveLength(2);
  });

  it.each([
    ["who printed it and when", "Printed by R. Sample 12/20/2026   Initials: ____"],
    ["who printed it, by a full name", "Printed by Sam Sample 12/20/2026"],
    ["a doctor and a phone number", "Dr. Tessa Example 555-555-0142"],
    ["a town, its state and code", "Springfield, EX 00000"],
    ["the next visit's day", "Next visit 01/12/2027"],
    ["a follow-up and its provider", "F/U 6 wks. Provider: L. Sample, NP"],
    ["a portal's button", "Request refill"],
    ["a receipt's thanks", "THANK YOU"],
    ["a slip's last line", "Keep this slip for your records."],
    ["when it was signed", "Electronically signed 12/19/2026 16:22"],
    ["who sealed the parcel", "Sealed by: station 4"],
    ["whom to call", "Questions? Call a pharmacist 24/7 at (555) 555-0142"],
    ["a nurse line", "Nurse line (555) 555-0142"],
    ["a ward that printed it", "Printed by: nursing station B        Initials: ____"],
  ])("keeps the page's ticks past a foot that is only %s", (_, line) => {
    expect(sureOn(...ROWS, line)).toHaveLength(2);
  });

  it("hands back why the page has no sure row, with the line that did it: a state said, before a line unread", () => {
    // The line stands under the first medicine, whose row has that doubt of its own; the other row has the page's.
    // With no word of stopping or changing it is an aside, for the person to wave off; with one, or where it
    // names a medicine, it is unread and stays.
    // The row it stands under keeps a doubt of its own for it (the line is in its block, and may be its own):
    // an aside adds its reason to the rows that have none, and never takes a row's over.
    expect(whyOf(ROWS[0]!, ROWS[1]!, "Bring this page to every visit, please", ROWS[2]!, ROWS[3]!)).toEqual([
      "aside: Bring this page to every visit, please",
    ]);
    expect(
      target
        .readRows({
          lines: level(
            typed(ROWS[0]!, ROWS[1]!, "Bring this page to every visit, please", ROWS[2]!, ROWS[3]!),
          ),
          barcodes: [],
        })
        .map(({ doubt }) => doubt),
    ).toEqual(["unsure", "page"]);
    // Not where the line gave the row a value, or holds a word of change: that row's doubt is its own.
    expect(
      target
        .readRows({
          lines: level(
            typed(ROWS[0]!, "Take 1 tablet daily, see the note about halving", ROWS[2]!, ROWS[3]!),
          ),
          barcodes: [],
        })
        .map(({ doubt }) => doubt),
    ).toEqual(["unsure", "page"]);
    expect(whyOf(ROWS[0]!, ROWS[1]!, "The little white ones he gave up", ROWS[2]!, ROWS[3]!)).toEqual([
      "unread: The little white ones he gave up",
    ]);
    // A line set off as a heading is, or a short one with a medicine under it, may head rows: never an aside.
    for (const heading of ["[ Kept in the hall cupboard ]", "2. ON THE GO", "Heart", "Para los huesos"])
      expect(whyOf(ROWS[0]!, ROWS[1]!, heading, ROWS[2]!, ROWS[3]!)[0]).toMatch(/^(?:unread|state): /);
    // Nor is one in words of change no rule reads as a state, or struck through with letters.
    for (const told of [
      "Therapy ceased owing to recurrent infection last spring",
      "The doctor said to cut it in half from here",
      "XXXX Warfarin 5 mg - 1 each morning XXXX",
    ])
      expect(whyOf(...ROWS, told)[0]).toMatch(/^(?:unread|state): /);
    // Nor is one that points at a medicine without its name, or speaks of giving, taking or resting one.
    for (const told of [
      "Vamos a darle un descanso a la del colesterol por unas semanas",
      "Ask the doctor about the little white ones",
      "Her heart pill is in the kitchen drawer now",
      "We are giving the morning one a rest for a while",
      "Qty 90   Refills 3   Dr. said to stay on it",
    ])
      expect(whyOf(...ROWS, told)[0]).toMatch(/^(?:unread|state): /);
    // A remark that speaks of medicines in general, or of refills, changes none of them.
    for (const told of [
      "Dr. Example is away until March, call the office about any medicines",
      "The nurse will phone about refills on Friday",
    ])
      expect(whyOf(...ROWS, told)[0]).toBe(`aside: ${told}`);
    // A remark under the last medicine is one, short as it is.
    expect(whyOf(...ROWS, "Love you, Mum")[0]).toBe("aside: Love you, Mum");
    // The line names a row's medicine: that row waits with a doubt of its own, and still shows the line.
    expect(
      target
        .readRows({
          lines: level(typed(...ROWS, "Please leave the Lisinopril out from here on")),
          barcodes: [],
        })
        .map(({ doubt, why }) => `${doubt}: ${why?.kind}: ${why?.lines.join(" | ")}`),
    ).toEqual([
      "unsure: unread: Please leave the Lisinopril out from here on",
      "unsure: unread: Please leave the Lisinopril out from here on",
    ]);
    // A state said is what the page is told of, and every line that held it is kept to show.
    expect(
      whyOf(
        "Medicine cabinet, checked by Sam",
        ...ROWS,
        "Bring this page to every visit, please",
        "Discontinued medications",
        "Warfarin 5 mg tablet",
        "Take 1 tablet daily",
      ),
    ).toEqual([
      "state: Medicine cabinet, checked by Sam | Bring this page to every visit, please | Discontinued medications",
    ]);
    // A row with a doubt of its own says that, and nothing of the page.
    expect(whyOf("Lisinopril 10 mg tablet (in place of the losartan)", ...ROWS.slice(1))).toEqual([
      "unread: Lisinopril 10 mg tablet (in place of the losartan)",
    ]);
  });
});

// Directions on a line of their own may be the medicine's over them or the one's under them. Only a page where
// every medicine has such a line, and none is left over, proves which.
describe("a page of line pairs", () => {
  const MEDS = [
    ["Lisinopril 10 mg tablet", "Take 1 tablet daily"],
    ["Metformin 500 mg tablet", "Take 1 tablet twice daily"],
    ["Sertraline 50 mg tablet", "Take 1 tablet every morning"],
  ] as const;
  const read = (lines: string[]) =>
    target
      .readRows({ lines: typed(...lines), barcodes: [] })
      .map(({ reading: { values }, doubt }) => `${values.name}: ${values.directions} ${doubt ?? "sure"}`);
  const RIGHT = MEDS.map(([name, how]) => `${name.split(" ")[0]}: ${how} sure`);

  it.each([
    ["the name over its directions", (name: string, how: string) => [name, how]],
    ["Rx over Sig", (name: string, how: string) => [`Rx: ${name}`, `Sig: ${how}`]],
    [
      "Medication over Directions",
      (name: string, how: string) => [`Medication: ${name}`, `Directions: ${how}`],
    ],
  ])("reads %s, each medicine with its own", (_, shape) => {
    expect(read(MEDS.flatMap(([name, how]) => shape(name, how)))).toEqual(RIGHT);
  });

  it.each([
    ["the directions first", MEDS.flatMap(([name, how]) => [how, name])],
    ["Sig over Rx", MEDS.flatMap(([name, how]) => [`Sig: ${how}`, `Rx: ${name}`])],
    ["one medicine with none", MEDS.flatMap(([name, how], at) => (at === 0 ? [name] : [name, how]))],
    [
      "a first medicine no rule took",
      MEDS.flatMap(([name, how], at) => [at === 0 ? "Zyxoprane" : name, how]),
    ],
  ])("calls no row sure with %s", (_, lines) => {
    expect(read(lines).filter((row) => row.endsWith(" sure"))).toEqual([]);
  });
});

// A printed line that tells of a medicine and went into no row is handed back, to be shown over the rows.
describe("a line no row took", () => {
  const unreadOf = (lines: readonly ScanLine[]) =>
    medicationPage({ lines, barcodes: [] }, lists, "2026-12-23").unread;
  const unread = (...lines: string[]) => unreadOf(typed(...lines));
  it("is handed back: directions over the first medicine, a medicine under a label no rule knows", () => {
    expect(unread("Take 1 tablet daily", "Lisinopril 10 mg tablet", "Take 1 tablet twice daily")).toEqual([
      "Take 1 tablet daily",
    ]);
    expect(unread("Supply: Lisinopril 10 mg tablet", "Sig: Take 1 tablet daily")).toEqual([
      "Supply: Lisinopril 10 mg tablet",
      "Sig: Take 1 tablet daily",
    ]);
  });
  it("leaves no row of its page sure, and a page's foot closes the last medicine", () => {
    const page = [
      "Lisinopril 10 mg tablet",
      "Take 1 tablet daily",
      "Page 1 of 1",
      "Next visit 3/4 at 10 mg dose review",
    ];
    expect(unread(...page)).toEqual(["Next visit 3/4 at 10 mg dose review"]);
    const [row] = target.readRows({ lines: typed(...page), barcodes: [] });
    expect([row?.reading.values.directions, row?.doubt]).toEqual(["Take 1 tablet daily", "page"]);
  });
  it("is none on a page read whole, its headings and page numbers left out", () => {
    expect(unread("Medications", "Lisinopril 10 mg tablet", "Take 1 tablet daily", "Page 1 of 1")).toEqual(
      [],
    );
    for (const page of [...CORPUS, ...FRESH, ...HELDOUT]) expect(unreadOf(page.lines), page.id).toEqual([]);
  });
});
