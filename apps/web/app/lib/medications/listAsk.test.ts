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

describe("a medicine's own words on a line of their own", () => {
  const REST = ["Losartan 50 mg tablet", "Take 1 tablet daily"];

  // A name's salt or release, wrapped under it: part of the name, never a line to ask about.
  it.each([
    [["Metformin", "Hydrochloride", "500 mg tablet", "Take 1 tablet daily"]],
    [["Metoprolol", "Succinate ER", "25 mg tablet", "Take 1 tablet every morning"]],
    [["Diltiazem", "Hydrochloride ER", "120 mg capsule", "Take 1 capsule daily"]],
  ])("asks nothing of %j, and both readers tick it", (medicine) => {
    for (const top of ["Medication List", "My medicines", "Medicines"])
      for (const target of [asking, today]) {
        const rows = read(target, [top, ...medicine, ...REST]);
        expect(rows).toHaveLength(2);
        expect(rows.filter(({ doubt }) => doubt)).toEqual([]);
      }
  });

  // A word the line broke off, its end alone on the next line: one word of the directions.
  it.each([
    ["Take 1 tablet by mouth every morn", "ing", "Take 1 tablet by mouth every morning"],
    ["Take 1 tablet by mouth daily with breakf", "ast", "Take 1 tablet by mouth daily with breakfast"],
    ["Take 1 tablet at bedt", "ime", "Take 1 tablet at bedtime"],
  ])("joins %j and %j, and asks nothing", (over, end, directions) => {
    for (const target of [asking, today]) {
      const rows = read(target, ["Medication List", "Amlodipine 5 mg tablet", over, end, ...REST]);
      expect(rows[0]?.reading.values.directions).toBe(directions);
      expect(rows.filter(({ doubt }) => doubt)).toEqual([]);
    }
  });

  // Small letters that end no word directions know are a line like any other.
  it.each(["not", "off", "hers"])("still holds the list for %j under a medicine", (end) => {
    const rows = read(asking, [
      "Medication List",
      "Amlodipine 5 mg tablet",
      "Take 1 tablet daily",
      end,
      ...REST,
    ]);
    expect(rows.some(({ doubt }) => doubt)).toBe(true);
  });
});

describe("a place's name", () => {
  const LIST = ["Metformin 500 mg - 1 tablet twice daily", "Lisinopril 10 mg - 1 tablet daily"];

  // Known by its own word, with nothing but a name beside it: the page's own, and nothing to ask.
  it.each([
    "EXAMPLE CORNER PHARMACY",
    "Maple Example Clinic",
    "Example General Hospital",
    "Farmacia Ejemplo",
    "Example Medical Center of the North",
  ])("asks nothing of %j over a list, and the list keeps its ticks", (place) => {
    for (const page of [
      [place, ...LIST],
      [place, "Medication List", ...LIST],
      ["Medication List", place, ...LIST],
    ]) {
      expect(question(page)).toBeNull();
      expect(read(asking, page).filter(({ doubt }) => doubt)).toEqual([]);
    }
  });

  // A line that says something of the medicines, or of what became of them, is asked about as before.
  it.each([
    "Returned to pharmacy",
    "Picked up at Example Pharmacy",
    "Example Pharmacy has the new one",
    "Ask the pharmacy about these",
    "Stopped at the hospital",
    "Example Pharmacy: refill the first only",
    "Hospital list, old",
  ])("still holds the list for %j", (line) => {
    expect(read(asking, [line, ...LIST]).every(({ doubt }) => doubt)).toBe(true);
  });

  it("asks only about the other line where one stands beside the place's name", () => {
    expect(question(["Maple Example Clinic", "Mom's other pills", ...LIST])).toEqual(["Mom's other pills"]);
  });
});

describe("a page's top, known by its form", () => {
  const LIST = ["Metformin 500 mg - 1 tablet twice daily", "Lisinopril 10 mg - 1 tablet daily"];

  // A title of title words, a place's name, one person's label, a date's: each piece of a closed kind.
  it.each([
    [["After Visit Summary"]],
    [["Discharge Medications"]],
    [["Current Medications (2)"]],
    [["Example Valley Hospital - Discharge Medication List"]],
    [["Maple Example Clinic - Visit Summary", "Patient: Ines Example"]],
    [["Patient: Ines Example    DOB 02/30/1948"]],
    [["Medications for Harold Example"]],
    [["Visit summary for Ines Example", "Printed 12/02/2026"]],
    [["Lista de medicamentos", "Paciente: Ramiro Ejemplo"]],
    [["Resident: Mr. P. Example", "Medication Record"]],
  ])("asks nothing of %j over a list, and the list keeps its ticks", (top) => {
    const page = [...top, ...LIST];
    expect(question(page)).toBeNull();
    expect(read(asking, page).filter(({ doubt }) => doubt)).toEqual([]);
  });

  // A second person is a second list: whose is each row? All of it is asked.
  it.each([
    [["Patient: Agnes Example", "Patient: Gordon Example"]],
    [["Medications for Harold Example", "Resident: Ines Example"]],
  ])("asks about both of %j", (top) => {
    expect(question([...top, ...LIST])).toEqual(top);
  });

  // Under a medicine a title may be said of it, and a word no title has makes a line like any other.
  it.each([
    [["Metformin 500 mg - 1 tablet twice daily", "After Visit Summary", "Lisinopril 10 mg - 1 tablet daily"]],
    [["Old medication list", ...LIST]],
    [["Medications she gave up", ...LIST]],
    [["Patient: stopped the first", ...LIST]],
    [["Medications to stop", ...LIST]],
    [["Past medications", ...LIST]],
    [["Patient says she takes only the first", ...LIST]],
    [["Medication list for the dog", ...LIST]],
  ])("still holds %j", (page) => {
    expect(read(asking, page).some(({ doubt }) => doubt)).toBe(true);
  });
});

describe("a sentence printed on every list", () => {
  const LIST = ["Metformin 500 mg - 1 tablet twice daily", "Lisinopril 10 mg - 1 tablet daily"];

  // Known by its opening, from a closed list: it says nothing of this list's rows.
  it.each([
    "Keep all medicines out of reach of children.",
    "Please bring this list to every appointment.",
    "Bring this sheet and all your pill bottles to each visit.",
    "Follow up with your doctor in 7 to 10 days.",
    "Return to the emergency department if you have a fever.",
    "Questions? Ask your pharmacist.",
    "Thank you for choosing Example Pharmacy.",
    "Mantenga todos los medicamentos fuera del alcance de los niños.",
  ])("asks nothing of %j over a list", (line) => {
    for (const page of [
      [line, ...LIST],
      ["Medication List", line, ...LIST],
    ])
      expect(question(page)).toBeNull();
  });

  // The same opening with a medicine named or a change told is a line like any other; so is any other sentence.
  it.each([
    "Please bring this list; the first one was stopped",
    "Keep all medicines out of reach, and she no longer takes the metformin",
    "Follow up with your doctor about stopping the lisinopril",
    "Bring this sheet, the old one is wrong",
    "Please keep giving the first two only",
    "Return to the emergency department, hold the water pill until then",
  ])("still holds the list for %j", (line) => {
    expect(read(asking, [line, ...LIST]).every(({ doubt }) => doubt)).toBe(true);
  });
});

describe("more of a page's top: a phone, a place by its kind, a portal, a table under it", () => {
  const LIST = ["Metformin 500 mg - 1 tablet twice daily", "Lisinopril 10 mg - 1 tablet daily"];

  it.each([
    [["CEDAR EXAMPLE PHARMACY  (555) 555-0142"]],
    [["Farmacia Ejemplo  Tel. (555) 555-0142"]],
    [["Example Pharmacy 555-0142 - Patient Profile"]],
    [["Example Neurology Associates"]],
    [["Example Family Medicine - Medication Record"]],
    [["Example Urology - Medication Review"]],
    [["Example Valley Health Partners"]],
    [["MyChart - Current Medications"]],
    [["Example Health Portal", "Current Medications"]],
  ])("asks nothing of %j over a list, and the list keeps its ticks", (top) => {
    const page = [...top, ...LIST];
    expect(question(page)).toBeNull();
    expect(read(asking, page).filter(({ doubt }) => doubt)).toEqual([]);
  });

  it("knows a title over a table as over lines", () => {
    const page = [
      "Example Lane Pharmacy - Patient Profile",
      "Drug name\tStr\tDirections",
      "METFORMIN\t500 MG\tTAKE 1 TABLET TWICE DAILY",
      "LISINOPRIL\t10 MG\tTAKE 1 TABLET DAILY",
    ];
    expect(question(page)).toBeNull();
    expect(read(asking, page).filter(({ doubt }) => doubt)).toEqual([]);
  });

  // A phone under a medicine, a kind's word with more said, and a number that is no phone stay as they were.
  it.each([
    [
      [
        "Metformin 500 mg - 1 tablet twice daily",
        "Example Pharmacy (555) 555-0142",
        "Lisinopril 10 mg - 1 tablet daily",
      ],
    ],
    [["Old Example Family Medicine list", ...LIST]],
    [["Cardiology stopped the first", ...LIST]],
    [["Example Pharmacy 2 of these", ...LIST]],
    [["Hospital Medications", ...LIST]],
    [["Oncology medicines only", ...LIST]],
  ])("still holds %j", (page) => {
    expect(read(asking, page).some(({ doubt }) => doubt)).toBe(true);
  });
});

describe("a family's own title", () => {
  const LIST = ["Metformin 500 mg - 1 tablet twice daily", "Lisinopril 10 mg - 1 tablet daily"];

  // One owner, then only a title's words: whose list it is, and nothing of a row.
  it.each([
    "Grandma Odette's medicines",
    "What Papa takes",
    "mom's pills + drops",
    "Grandpa Lew's pills",
    "Nana's medicines (typed by Lottie)",
    "Aunt Winifred - current list",
    "Uncle Barnaby - medicines",
    "Harold's medication list",
  ])("asks nothing of %j over a list, and the list keeps its ticks", (title) => {
    const page = [title, ...LIST];
    expect(question(page)).toBeNull();
    expect(read(asking, page).filter(({ doubt }) => doubt)).toEqual([]);
  });

  // A word no title has, a state, a kind of medicine, a bracket that proves no name: a line like any other.
  it.each([
    "Mom's old meds",
    "What Dad used to take",
    "What Dad doesn't take",
    "Grandma's hospital medicines",
    "Dad's meds before the surgery",
    "Mom's pills he stopped",
    "Dad's meds - not these",
    "Mom's and Dad's pills",
    "Nana's eyes + pills",
    "Heart meds for Rosalind",
    "Mom's Medication List (Earlier Version)",
    "Meds for Dad (Walter Example)",
    "auntie bev",
  ])("still holds the list for %j", (title) => {
    expect(read(asking, [title, ...LIST]).some(({ doubt }) => doubt)).toBe(true);
  });

  // Two owners are two lists; under a medicine a title may be said of it.
  it.each([
    [["Mom's meds", "Dad's meds", ...LIST]],
    [["Grandma Odette's medicines", "Patient: Ines Example", ...LIST]],
    [["Metformin 500 mg - 1 tablet twice daily", "Mom's pills", "Lisinopril 10 mg - 1 tablet daily"]],
  ])("still holds %j", (page) => {
    expect(read(asking, page).some(({ doubt }) => doubt)).toBe(true);
  });
});
