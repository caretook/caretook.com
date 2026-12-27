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

// One question for a whole list (a try, `ListLists.ask`): the lines nothing read, word for word, and whether any
// of them stops or changes a medicine. A "No" ticks the rows that wait on it, so it is asked only where no line
// shown may be a part of some medicine and none says a change the rules can see themselves. Read with the names
// the app has. Every page is made up.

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
const asking = medicationListTarget({ ...lists, ask: true });
const today = medicationListTarget(lists);
const read = (target: typeof asking, page: readonly string[]) =>
  target.readRows({ lines: page.map((text) => ({ text })), barcodes: [] });
const nameOf = ({ reading }: ReturnType<typeof read>[number]) =>
  reading.values.name ?? reading.values.nameRead;
/** The lines the question shows, or null where it isn't asked. */
const question = (page: readonly string[]) =>
  read(asking, page).find(({ why }) => why?.kind === "ask")?.why?.lines ?? null;
/** The rows a "No" would tick: those that wait on the question and on nothing else. */
const byNo = (page: readonly string[]) =>
  read(asking, page)
    .filter(({ doubt, why }) => doubt === "page" && why?.kind === "ask")
    .map(nameOf);
/** Whether the page is one whose rows all wait today, for lines nothing read. */
const held = (page: readonly string[]) =>
  read(today, page).some(({ why }) => why !== undefined && why.kind !== "state" && why.kind !== "order");

// Three layouts of one list: a line each with a dash, numbered with a colon, and a pharmacy's two lines.
const DASHED = [
  "Lisinopril 10 mg - 1 tablet daily",
  "Metformin 500 mg - 1 tablet twice daily",
  "Atorvastatin 20 mg - 1 tablet at bedtime",
];
const NUMBERED = [
  "1. Lisinopril 10 mg: take 1 tablet daily",
  "2. Metformin 500 mg: take 1 tablet twice daily",
  "3. Atorvastatin 20 mg: take 1 tablet at bedtime",
];
const TWO_LINES = [
  "LISINOPRIL 10 MG TABLET",
  "Take 1 tablet daily",
  "METFORMIN 500 MG TABLET",
  "Take 1 tablet twice daily",
  "ATORVASTATIN 20 MG TABLET",
  "Take 1 tablet at bedtime",
];
const LAYOUTS = [
  ["a line each", DASHED],
  ["numbered", NUMBERED],
  ["two lines each", TWO_LINES],
] as const;
const ALL = ["Lisinopril", "Metformin", "Atorvastatin"];
/** The list with these lines over it and those under it. */
const around = (list: readonly string[], over: readonly string[], under: readonly string[] = []) => [
  ...over,
  ...list,
  ...under,
];

describe.each(LAYOUTS)("one question for the list, %s", (_, list) => {
  it("shows the lines nothing read, and a No ticks every row read whole", () => {
    const over = ["Cedar Hollow Family Practice", "Ask Noor about the parking pass"];
    const page = around(list, over);
    expect(held(page)).toBe(true);
    expect(question(page)).toEqual(over);
    expect(byNo(page)).toEqual(ALL);
  });

  it("leaves the row a shown line stands under for a look: the line may be its own", () => {
    const page = around(list, ["Cedar Hollow Family Practice"], ["Cousin Wendell has the spare key"]);
    expect(question(page)).toContain("Cousin Wendell has the spare key");
    expect(byNo(page)).toEqual(ALL.slice(0, 2));
  });

  it("changes nothing where it isn't switched on", () => {
    const page = around(list, ["Cedar Hollow Family Practice"]);
    expect(read(today, page).some(({ why }) => why?.kind === "ask")).toBe(false);
  });

  it.each([
    "[ Back on the shelf ]",
    "RETIRED FROM THE CUPBOARD",
    "We gave these up in October.",
    "The doctor cancelled the bottom one",
    "Her dose was lowered at the last visit",
  ])("isn't asked where the rules see a change themselves: %s", (line) => {
    const page = [...list.slice(0, 2), line, ...list.slice(2)];
    expect(question(page)).toBeNull();
    expect(byNo(page)).toEqual([]);
  });

  it.each([
    "nana AM/PM",
    "uncle ray bedtime stuff and morning",
    "grandpa daily",
    "Give these at 9:00",
    "20 units",
    "all of these PO",
  ])(
    "isn't asked where a line may be a part of some medicine (a time, how often, a dose, a way in): %s",
    (line) => {
      const page = around(list, ["Cedar Hollow Family Practice", line]);
      expect(question(page)).toBeNull();
      expect(byNo(page)).toEqual([]);
    },
  );

  it("is asked of an everyday line that only holds a word the routes share", () => {
    const over = ["Cedar Hollow Family Practice", "The folder is by the phone"];
    expect(question(around(list, over))).toEqual(over);
  });

  it("isn't asked beside a name no list has that is written as a generic with its salt", () => {
    const page = around(
      list,
      ["Cedar Hollow Family Practice"],
      ["Zorvanexina clorhidrato 500 mg - 1 tablet daily"],
    );
    expect(question(page)).toBeNull();
  });
});

describe("a medicine nobody read", () => {
  // A brand no list has, its name cut at its hyphen, beside its generic at another dose.
  it.each([
    ["over the list", ["Greyfield Cardiology", "K-Zorv 20 mEq - take 1 tablet daily", ...DASHED]],
    [
      "between two medicines",
      ["Greyfield Cardiology", DASHED[0]!, DASHED[1]!, "K-Zorv 20 mEq - take 1 tablet daily", DASHED[2]!],
    ],
    [
      "numbered among the rest",
      ["Greyfield Cardiology", NUMBERED[0]!, "2. K-Zorv 20 mEq: take 1 tablet daily", NUMBERED[2]!],
    ],
  ])("is a row to look at, or holds the question back: %s", (_, page) => {
    const rows = read(asking, page);
    const missed = rows.find((row) => /K-Zorv|Zorv/.test(nameOf(row) ?? ""));
    // Read as a row of its own it is never sure; unread, no "No" may tick what stands beside it.
    if (missed) expect(missed.doubt).toBeDefined();
    else expect(byNo(page)).toEqual([]);
    expect(missed !== undefined || question(page) === null).toBe(true);
  });
});

describe("a medicine's own line that says more than the medicine", () => {
  // Words on one row that speak of another ("the one above is out") hold the page, and that line is the row's
  // own: it is no line to show as "not part of a medication", so nothing is asked and no No ticks the other.
  const OVER = "Cedar Hollow Family Practice";
  const said = (page: readonly string[]) => [question(page), byNo(page)];
  it.each([
    " (new, the one above is out)",
    ", supplants the one above",
    ", takes over from the sugar pill above",
    "; the one above has done its job",
    ", she takes this and not the one above",
  ])("a line each: %s", (tail) => {
    const page = [OVER, DASHED[0]!, "Glipizide 5 mg - 1 tablet daily", DASHED[1]! + tail, DASHED[2]!];
    expect(said(page)).toEqual([null, []]);
  });

  it("numbered, in Spanish, and a pharmacy's two lines", () => {
    expect(
      said([
        OVER,
        NUMBERED[0]!,
        "2. Glipizide 5 mg: take 1 tablet daily",
        "3. Metformin 500 mg: take 1 tablet twice daily, new, was #2",
      ]),
    ).toEqual([null, []]);
    expect(
      said([
        OVER,
        "Lisinopril 10 mg - 1 tableta al día",
        "Glipizida 5 mg - 1 tableta al día",
        "Metformina 500 mg - 1 tableta dos veces al día, sustituye a la de arriba",
      ]),
    ).toEqual([null, []]);
    expect(
      said([
        OVER,
        ...TWO_LINES.slice(0, 2),
        "GLIPIZIDE 5 MG TABLET",
        "Take 1 tablet daily",
        "METFORMIN 500 MG TABLET (takes over from the one above)",
        "Take 1 tablet twice daily",
      ]),
    ).toEqual([null, []]);
  });

  it("a table's note cell", () => {
    const page = [
      OVER,
      "Medication\tDose\tDirections\tNotes",
      "Lisinopril\t10 mg\t1 tablet daily\t",
      "Glipizide\t5 mg\t1 tablet daily\t",
      "Metformin\t500 mg\t1 tablet twice daily\tnew, the one above is out",
    ];
    expect(byNo(page)).toEqual([]);
  });
});

describe("what a No never ticks", () => {
  const OVER = ["Cedar Hollow Family Practice"];

  it.each([
    ["no directions", "Metoclopramide 10 mg -"],
    ["no directions, a mark where they stand", "Metoclopramide 10 mg x"],
    ["no strength", "Metoclopramide - 1 tablet daily"],
  ])("a row with %s", (_, line) => {
    const page = [...OVER, ...DASHED, line];
    expect(question(page)).toEqual(OVER);
    expect(byNo(page)).toEqual(ALL);
  });

  it("a grid of days or times of day, whatever its rows read as", () => {
    const page = [
      ...OVER,
      "Medication\tStrength\tMorning\tNoon\tEvening\tBedtime",
      "Lisinopril\t10 mg\t1\t\t\t",
      "Metformin\t500 mg\t1\t\t1\t",
    ];
    expect(question(page)).toBeNull();
    expect(byNo(page)).toEqual([]);
  });

  it("a page that says a state, or one whose hold no line shows", () => {
    const page = [...OVER, ...DASHED.slice(0, 2), "Discontinued", DASHED[2]!];
    expect(question(page)).toBeNull();
  });
});

// "Reason: ran out", "Reason: too low", "For: nothing": what stands after such a label may say why a medicine is
// no longer taken, in words no list closes. The line is filled as read, shown, and asked about with the rest.
describe("a reason on a line of its own under its medicine", () => {
  it.each([
    ["Reason: ran out", "Reason: too low", "For: nothing"],
    ["Reason: diabetes", "Reason: blood pressure", "For: cholesterol"],
    ["Indication: not sure", "Indication: ask the doctor", "Indication: none"],
    ["Use: heart failure", "Use: diabetes", "Use: cholesterol"],
  ])("is shown and asked about (%s)", (...reasons) => {
    const page = ["Medication List", ...DASHED.flatMap((line, at) => [line, reasons[at]!])];
    expect(question(page)).toEqual(reasons);
    // No row opens ticked; a "No" ticks them, each with its reason as read.
    expect(read(asking, page).filter(({ doubt }) => !doubt)).toEqual([]);
    expect(byNo(page)).toEqual(ALL);
  });

  it("a reason in a column of its own, or set off on the medicine's line, asks nothing", () => {
    expect(
      question([
        "Medication\tDirections\tReason",
        "Lisinopril 10 mg\t1 tablet daily\tblood pressure",
        "Metformin 500 mg\t1 tablet twice daily\tdiabetes",
      ]),
    ).toBeNull();
    expect(question(DASHED.map((line) => `${line} (for blood pressure)`))).toBeNull();
  });
});

describe("two pages labelled as two patients", () => {
  it("are held by no question: a No says nothing of whose each row is", () => {
    const rows = asking.readRows({
      lines: [
        ...["Patient: Pat Sample", ...DASHED.slice(0, 2)].map((text) => ({ text, page: 0 })),
        ...["Patient: Sam Example", DASHED[2]!].map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });
    expect(rows).toHaveLength(3);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    expect(rows.filter(({ why }) => why?.kind === "ask")).toEqual([]);
  });

  const labelled = (first: string, second: string) =>
    asking.readRows({
      lines: [
        ...[first, ...DASHED.slice(0, 2)].map((text) => ({ text, page: 0 })),
        ...[second, DASHED[2]!].map((text) => ({ text, page: 1 })),
      ],
      barcodes: [],
    });

  it.each([
    ["Patient: Sam Sample", "Patient: Sam Sample Jr"],
    ["Patient: Ann Sample", "Patient: Mary Ann Sample"],
    ["Patient: Sam Sample", "Patient: Ann Sample"],
  ])("are two people where more than a letter differs: %s, %s", (first, second) => {
    const rows = labelled(first, second);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    expect(rows.filter(({ why }) => why?.kind === "ask")).toEqual([]);
  });

  // The bare name fits both, and they are two (B-4176).
  it.each([
    [["Sam Sample", "Sam J Sample", "Sam K Sample"]],
    [["Sam J Sample", "Sam Sample", "Sam K Sample"]],
    [["Sam J Sample", "Sam K Sample", "Sam Sample"]],
  ])("are two people where two initials differ, whatever name stands beside them: %j", (names) => {
    const rows = asking.readRows({
      lines: names.flatMap((name, page) =>
        [`Patient: ${name}`, DASHED[page]!].map((text) => ({ text, page })),
      ),
      barcodes: [],
    });
    expect(rows).toHaveLength(3);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    expect(rows.filter(({ why }) => why?.kind === "ask")).toEqual([]);
  });

  it("are one person where only a middle initial differs, so the question is asked", () => {
    const rows = labelled("Patient: Sam Sample", "Patient: Sam J. Sample");
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    expect(rows.filter(({ why }) => why?.kind === "ask")).toHaveLength(3);
  });
});

describe("a list that gives no directions at all", () => {
  // A pill organizer's sheet: names and strengths. Without a title its rows tick; under one, a No ticks them.
  const ROWS = ["Carbidopa-Levodopa 25-100 mg", "Rasagiline 1 mg", "Quetiapine 25 mg", "Midodrine 5 mg"];

  it("lets a No tick its rows, each with its strength", () => {
    const page = ["WEEKLY PILL ORGANIZER - Ines Example", ...ROWS];
    expect(question(page)).toEqual(["WEEKLY PILL ORGANIZER - Ines Example"]);
    expect(byNo(page)).toHaveLength(4);
  });

  it("still leaves a row with no strength for a look", () => {
    // (And the medicine it stands under waits with it: the line may be said of that one.)
    const page = ["WEEKLY PILL ORGANIZER - Ines Example", ...ROWS, "Melatonin"];
    expect(byNo(page)).toEqual(["Carbidopa-levodopa", "Rasagiline", "Quetiapine"]);
  });

  it("still leaves a row with no directions for a look among rows that have them", () => {
    const page = [
      "WEEKLY PILL ORGANIZER - Ines Example",
      "Rasagiline 1 mg",
      "Quetiapine 25 mg - 1 tablet at bedtime",
      "Midodrine 5 mg - 1 tablet three times daily",
    ];
    expect(byNo(page)).toEqual(["Quetiapine", "Midodrine"]);
  });
});

describe("a heading that says when its medicines are taken", () => {
  // "As needed" over a part of the list is how every row under it is taken: read into no row, so no row may tick,
  // at open or by a "No" (a truthful one: the heading stops and changes nothing).
  const sure = (target: typeof asking, page: readonly string[]) =>
    read(target, page)
      .filter(({ doubt }) => !doubt)
      .map(nameOf);

  // Written so that it is surely a heading ("As needed:", "PRN medications"), it is read into its rows
  // (listWhen.test.ts). Bare under a medicine, in capitals too, it may be said of that one.
  it.each(["As needed", "AS NEEDED", "PRN", "Weekly"])(
    "%s alone on a line between medicines of two lines holds the page, with nothing to ask",
    (heading) => {
      const page = [
        "Current Medications",
        "lisinopril 10 mg tablet",
        "Take 1 tablet by mouth daily",
        "metformin 500 mg tablet",
        "Take 1 tablet by mouth twice daily",
        heading,
        "tramadol 50 mg tablet",
        "Take 1 tablet by mouth every 6 hours",
      ];
      expect(sure(today, page)).toEqual([]);
      expect(sure(asking, page)).toEqual([]);
      expect(question(page)).toBeNull();
      expect(byNo(page)).toEqual([]);
    },
  );

  it("a day of the week over rows is no line to ask about", () => {
    const page = [...DASHED.slice(0, 2), "Sundays only", "Alendronate 70 mg - 1 tablet in the morning"];
    expect(sure(asking, page)).toEqual([]);
    expect(question(page)).toBeNull();
    expect(byNo(page)).toEqual([]);
  });

  it("directions that run on to a line of their own keep it, and their row its tick", () => {
    const page = [
      "lisinopril 10 mg tablet",
      "Take 1 tablet by mouth daily",
      "tramadol 50 mg tablet",
      "Take 1 tablet by mouth every 6 hours",
      "as needed for pain",
      "metformin 500 mg tablet",
      "Take 1 tablet by mouth twice daily",
    ];
    const rows = read(today, page);
    expect(rows.map(({ doubt }) => doubt)).toEqual([undefined, undefined, undefined]);
    expect(rows[1]!.reading.values.directions).toMatch(/as needed for pain$/);
  });
});

describe("a line that is offered as a row to add is not asked about as well", () => {
  const offered = (page: readonly string[]) =>
    read(asking, page)
      .filter(({ doubt }) => doubt === "missed")
      .map(nameOf);

  it("offers a line that names a medicine no row has, and asks nothing where it was the only line", () => {
    const page = [...DASHED, "also gabapentin"];
    expect(offered(page)).toEqual(["Gabapentin"]);
    expect(question(page)).toBeNull();
    // The line is asked at its own row only: the rows read as though it weren't on the page, the one right over
    // it too, which doesn't carry it.
    const rows = read(asking, page);
    expect(rows.map(({ doubt }) => doubt ?? null)).toEqual([null, null, null, "missed"]);
    expect(rows[2]!.source).not.toContain("gabapentin");
  });

  it("asks only about the lines it does not offer", () => {
    const page = [...DASHED, "also gabapentin", "Printed by the front desk"];
    expect(offered(page)).toEqual(["Gabapentin"]);
    expect(question(page)).toEqual(["Printed by the front desk"]);
    // The line that stays is right under the last medicine now: that row waits for a look, as under any such line.
    expect(byNo(page)).toEqual(["Lisinopril", "Metformin"]);
  });

  it("offers the same row as the app's way today", () => {
    const page = [...TWO_LINES, "also gabapentin"];
    const rows = (target: typeof asking) => read(target, page).filter(({ doubt }) => doubt === "missed");
    expect(rows(asking)).toEqual(rows(today));
    expect(rows(asking)).toHaveLength(1);
  });

  it("a strength nobody named is a row to add, as it is today, and no row of its own beside that", () => {
    const page = ["the little white one 25 mg", ...TWO_LINES];
    const rows = (target: typeof asking) =>
      read(target, page).map(({ reading, doubt, source }) => [reading.values, doubt, source]);
    expect(rows(asking)).toEqual(rows(today));
    expect(read(asking, page).filter(({ source }) => source === page[0])).toEqual([
      { reading: { values: { strength: "25 mg" }, unsure: [] }, source: page[0], doubt: "missed" },
    ]);
  });

  it("beside such a row, a line with a held row of its own is offered no second time", () => {
    const page = [
      "the little white one 25 mg",
      DASHED[0]!,
      DASHED[1]!,
      "her gabapentin 100 mg is new",
      DASHED[2]!,
    ];
    const from = (target: typeof asking, line: string) =>
      read(target, page).filter(({ source }) => source.split("\n").includes(line));
    expect(from(asking, page[3]!)).toHaveLength(1);
    expect(from(asking, page[3]!)).toHaveLength(from(today, page[3]!).length);
    expect(from(asking, page[0]!).map(({ doubt }) => doubt)).toEqual(["missed"]);
  });

  it("offers no row for a line it asks about", () => {
    const page = [...DASHED, "Printed by the front desk"];
    expect(offered(page)).toEqual([]);
    expect(question(page)).toEqual(["Printed by the front desk"]);
  });
});

describe("a line that speaks of an allergy is never asked about nor offered", () => {
  const LIST = [...DASHED, "Amoxicillin 500 mg - 1 capsule daily"];
  const LINES = [
    ["Alérgico a penicilina"],
    ["No es alérgico a la penicilina"],
    ["Not allergic to latex."],
    ["Not allergic to latex.", "Allergic to statins."],
    ["Allergic to statins.", "Not allergic to latex."],
    ["She had an allergic reaction to Lipitor"],
    ["Allergic to something in her heart pills"],
    ["Mom is allergic to Lipitor"],
    ["Allergy clinic said penicillin is out"],
    ["For her amoxicillin allergy"],
    ["Allergy shots: bad reaction"],
    ["Allergy clinic said no more shots"],
    ["Bad reaction to allergy relief"],
    ["Rash from allergy tablets"],
    ["RASH FROM ALLERGY TABLETS"],
    ["Allergy pills: throat closes"],
    ["Allergy tablets - trouble breathing"],
    ["Hospitalized for allergic reaction"],
    ["Seasonal allergies bother her"],
    ["Hates allergy pills"],
    // Something happened to her, by words no list of harm holds: the medicine named is the culprit.
    ["Losartan sent her to the ER for allergic reaction"],
    ["Losartan - was treated for allergic reaction"],
    ["Losartan: had to go to the ER for allergic reaction"],
    ["She was hospitalized after Lipitor for allergic reaction"],
    ["Lipitor sent her to the ER for allergic reaction"],
    ["Lipitor after for allergic reaction"],
    ["For severe allergic reaction: Lipitor"],
    ["OTC: Lipitor for allergic reaction, itchy skin"],
    ["Zyrtec - allergy"],
    ["Losartan - itching for allergic reaction"],
    ["Allergy medicine: Zyrtec - itching"],
    ["Allergy medicine: Zyrtec gave her a rash"],
    ["Zyrtec for allergies, throat closed"],
    ["Zyrtec for allergies 12/3 days"],
    ["Sent her to allergy clinic"],
  ];
  it.each(
    LINES.flatMap((lines) => [
      [...lines, ...LIST],
      [...LIST, ...lines],
    ]).map((page) => [page]),
  )("%j", (page) => {
    expect(question(page)).toBeNull();
    const rows = read(asking, page);
    expect(rows.filter(({ doubt }) => doubt === "missed")).toEqual([]);
    // Every line of it is shown with a row it holds.
    for (const line of page.filter((one) => !LIST.includes(one)))
      expect(rows.some(({ source, why }) => source.includes(line) || why?.lines.includes(line))).toBe(true);
  });

  it.each([
    "Allergies: none",
    "NKDA",
    "Sin alergias conocidas",
    "Asthma and allergy plan for K. Pretendo",
    "Allergies: No known drug allergies",
    "ALLERGIES: NO KNOWN ALLERGIES",
    "No Known Allergies (NKA)",
    "Allergies: None reported",
    "No drug allergies reported",
    "Drug allergies: No known",
    "Allergies/Intolerances: none",
    "No allergies on file",
    "Allergies: Not on file",
    "Pretendo Allergy Associates",
    "Asthma & Allergy Associates of Pretendo",
  ])("%s says there is none, or titles the list: it may be asked about", (line) => {
    expect(question([...LIST, line])).toEqual([line]);
  });

  it.each([
    "Zyrtec for allergies",
    "Zyrtec for seasonal allergies",
    "Zyrtec para la alergia",
    "My allergy medicine: Zyrtec",
    "OTC: Zyrtec by mouth for allergies",
    "also Zyrtec by mouth for allergies",
    "Zyrtec tablets by mouth for allergies",
    "Zyrtec is for allergies",
    "Allergy pills: Zyrtec",
    "OTC: Zyrtec for allergies when needed",
    "OTC: Zyrtec for allergies once a day",
    "OTC: Zyrtec for allergies at night",
    "also Zyrtec for allergies in the spring",
    "OTC: Zyrtec - seasonal allergies",
    "Allergy medicine: generic Zyrtec",
    "OTC: Zyrtec for allergies and itching",
    "Children's Zyrtec for itchy eyes and allergies",
    "Zyrtec 1 tablet at bedtime for her seasonal allergies",
    "Zyrtec every 24 hours as needed for allergies",
    "Zyrtec over the counter for allergies",
    "OTC meds: Zyrtec for allergies",
    "I take Zyrtec for allergies",
    "Also Zyrtec-D for allergies",
    "OTC: Zyrtec as directed for allergies",
    "OTC: Zyrtec 1/2 tablet daily for allergies",
    "OTC: Zyrtec ½ tablet daily for allergies",
    "OTC: Zyrtec for hives and allergies",
    "Allergy medicine: Zyrtec in spring and fall",
  ])("%s gives a reason: the medicine is still offered", (line) => {
    expect(read(asking, [...LIST, line]).map(nameOf)).toContainEqual(expect.stringMatching(/^Zyrtec/));
  });

  // The rule asks what is harmless: one word more than it knows, wherever it stands, and the line holds the list.
  it.each(
    [
      "hospital",
      "ER",
      "sent",
      "her",
      "was",
      "after",
      "rash",
      "throat",
      "stopped",
      "avoid",
      "no",
      "bad",
      "dizzy",
      "blorp",
    ].flatMap((word) =>
      [
        "OTC: Zyrtec for allergies when needed",
        "Allergy medicine: generic Zyrtec",
        "Take 1 tablet by mouth daily for allergies",
        "OTC: Zyrtec - seasonal allergies",
      ].flatMap((line) => {
        const all = line.split(" ");
        const at = all.indexOf("Zyrtec") + 1 || 5;
        return [`${line} ${word}`, [...all.slice(0, at), word, ...all.slice(at)].join(" ")];
      }),
    ),
  )("%s holds the list, and offers nothing", (line) => {
    const rows = read(asking, [...LIST, line]);
    expect(question([...LIST, line])).toBeNull();
    expect(rows.filter(({ doubt }) => !doubt || doubt === "missed")).toEqual([]);
  });
});

describe("a label of what is bought without a prescription", () => {
  it.each([
    "OTC: Tylenol",
    "OTC: Tylenol for headaches",
    "Supplements: melatonin",
    "Vitamins: melatonin",
    "Sin receta: Tylenol",
    "Supplements: fish oil",
    "Vitamins: Vitamin D3",
    "Vitamins: folic acid",
    "Supplements: calcium carbonate",
    "also metoprolol succinate",
  ])("%s keeps the list's ticks and is offered", (line) => {
    const rows = read(asking, [...DASHED, line]);
    expect(rows.map(({ doubt }) => doubt)).toEqual([undefined, undefined, undefined, "missed"]);
  });

  it.each([
    "With: aspirin",
    "Avoid: aspirin",
    "Not with: aspirin",
    "OTC: avoid aspirin",
    "OTC: Tylenol took the place of it",
    "OTC: Tylenol for the pill above",
    "OTC: Tylenol for the others",
    "OTC: Tylenol for everything above",
    "OTC: Tylenol para el resto",
    "OTC: Tylenol ↑",
    "OTC: Tylenol and",
    "OTC: Tylenol, none of these",
    "OTC: Tylenol only, nothing else",
    "Vitamins: melatonin and nothing above",
    "Supplements: fish oil instead",
    "Supplements: no fish oil",
    "Tylenol took the place of it",
  ])("%s is no such label: every row waits", (line) => {
    expect(read(asking, [...DASHED, line]).filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it("holds a row whose directions end open", () => {
    const rows = read(asking, ["Oxycodone 5 mg - 1 tablet every 6 hours as needed for", "OTC: Tylenol"]);
    expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
  });
});

describe("a medicine whose name stands within another's", () => {
  it.each([
    ["Levocetirizine 5 mg - 1 tablet daily", "also Cetirizine"],
    ["Desloratadine 5 mg - 1 tablet daily", "also Loratadine"],
  ])("beside %s, %s is its own and costs no tick", (row, line) => {
    const rows = read(asking, [row, "Omeprazole 20 mg - 1 capsule daily", line]);
    expect(rows.map(({ doubt }) => doubt)).toEqual([undefined, undefined, "missed"]);
  });
});

describe("a line that opens with a medicine's other name", () => {
  const LIST = [
    "Furosemide 20 mg - 1 tablet daily",
    "Lisinopril 10 mg tablet",
    "Take 1 tablet by mouth daily",
  ];
  it.each(["Lasix is done with", "Lasix - see Dr. Lee first"])("%s holds the rows", (line) => {
    for (const page of [
      [...LIST, line],
      [line, ...LIST],
    ])
      expect(read(asking, page).filter(({ doubt }) => !doubt)).toEqual([]);
  });
});

describe("a line under the allergies' heading that names part of one listed medicine", () => {
  const PLAIN = ["Lisinopril 10 mg", "Take 1 tablet daily", "Sertraline 50 mg", "Take 1 tablet daily"];
  const PRN = "Take 1 tablet every 6 hours as needed";
  it.each([
    ["Acetaminophen-Codeine 300-30 mg", "Codeine - nausea"],
    ["Norco 5-325 mg", "Hydrocodone - itching"],
    ["Norco 5-325 mg", "Hydrocodone"],
    ["Acetaminophen-Codeine 300-30 mg", "Codeine - GI upset"],
    ["Acetaminophen-Codeine 300-30 mg", "Codeine: made her sick"],
    ["Acetaminophen-Codeine 300-30 mg", "Codeine (throat swelling)"],
    ["Furosemide 20 mg", "Lasix - rash"],
  ])("beside %j, %j holds that row alone and is no row to add", (first, line) => {
    for (const pages of [
      [[first, PRN, ...PLAIN, "ALLERGIES", line]],
      [
        [first, PRN, ...PLAIN.slice(0, 2)],
        [...PLAIN.slice(2), "ALLERGIES", line],
      ],
    ]) {
      const rows = asking.readRows({
        lines: pages.flatMap((lines, page) => lines.map((text) => ({ text, page }))),
        barcodes: [],
      });
      expect(rows.map(({ doubt }) => doubt)).toEqual(["unsure", undefined, undefined]);
      expect(rows[0]!.source.split("\n").filter((one) => one === line)).toEqual([line]);
    }
  });

  it.each(["or codeine", "Codeine and", "Codeine - or", "Codeine - stopped 3/4"])(
    "%j, which may be more, holds them all",
    (line) => {
      const rows = read(asking, ["Norco 5-325 mg", PRN, ...PLAIN, "ALLERGIES", line]);
      expect(rows.filter(({ doubt }) => !doubt)).toEqual([]);
    },
  );
});

describe("a plain allergies' part at the end of a list", () => {
  const LIST = ["Norco 5-325 mg", "Take 1 tablet every 6 hours as needed", ...DASHED];
  const HEADS = [
    "ALLERGIES",
    "Drug Allergies",
    "Medication Allergies:",
    "Allergies / Intolerances",
    "Allergies (2)",
  ];
  it.each([
    [["Penicillin - rash"]],
    [["No Known Drug Allergies"]],
    [["NKDA"]],
    [["None known"]],
    [["Latex, sulfa"]],
    [["Sulfa (Sulfonamide Antibiotics)", "Reaction: hives"]],
    [["Penicillins", "Shellfish - swelling of the lips", "Azithromycin - nausea"]],
  ])("costs no row its tick: %j", (lines) => {
    for (const target of [today, asking])
      for (const head of HEADS) {
        const rows = read(target, [...LIST, head, ...lines]);
        expect(rows.every(({ doubt }) => !doubt)).toBe(true);
        expect(rows.some(({ source }) => lines.some((line) => source.includes(line)))).toBe(false);
      }
  });

  it.each(["Codeine - rash? unsure", "Codeine - see above", "Codeine - none"])(
    "offers no allergen as a medicine to add: %j",
    (line) => {
      for (const target of [today, asking])
        expect(read(target, [...LIST, "ALLERGIES", line]).filter(({ doubt }) => doubt === "missed")).toEqual(
          [],
        );
    },
  );

  it.each([
    ["NKDA", "Benadryl - itching"],
    ["Penicillin - rash", "Benadryl - itching"],
    ["Penicillin - rash", "Gabapentin - nausea"],
    ["Penicillin - rash", "Codeine - cough"],
  ])("beside %j still offers what may be a medicine that is taken: %j", (allergy, line) => {
    const rows = read(asking, [...DASHED, "ALLERGIES", allergy, line]);
    expect(rows.find(({ doubt }) => doubt === "missed")?.source).toBe(line);
  });

  it("one doubtful line and none of the part is let off: every row waits", () => {
    for (const lines of [
      ["Penicillin - rash", "or codeine"],
      ["Penicillin - rash", "Throw away"],
      ["Penicillin - rash", "NKDA"],
    ])
      expect(read(asking, [...LIST, "ALLERGIES", ...lines]).filter(({ doubt }) => !doubt)).toEqual([]);
  });

  it("holds the row an allergy is of, and no other", () => {
    for (const [line, held] of [
      ["Hydrocodone - itching", "Norco"],
      ["Opioids", "Norco"],
      ["Norco - rash", "Norco"],
    ] as const) {
      const rows = read(today, [...LIST, "ALLERGIES", "Penicillin - rash", line]);
      expect(rows.filter(({ doubt }) => doubt).map(nameOf)).toEqual([held]);
      expect(rows[0]!.source).toContain(line);
    }
  });

  it.each([
    "or codeine",
    "Codeine and",
    "no aspirin",
    "cough",
    "for 7 days",
    "Penicillin - stopped 3/4",
    "Wrong patient",
  ])("%j under it may be more: the medicine over it waits", (line) => {
    for (const target of [today, asking])
      expect(read(target, [...LIST, "ALLERGIES", line]).at(-1)!.doubt).toBeDefined();
  });

  it("holds a medicine whose directions stand unfinished over the heading", () => {
    const rows = read(today, [...LIST, "Sertraline 50 mg", "Take 1 tablet daily with", "ALLERGIES", "Milk"]);
    expect(rows.at(-1)!.doubt).toBeDefined();
  });
});
