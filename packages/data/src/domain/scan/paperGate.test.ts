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

describe("whose paper it is", () => {
  const other = [
    h("Your medications"),
    t(["Medicine", "Dose", "How to take"], ["warfarin", "5 mg", "1 tablet daily"]),
  ];

  it("holds every row where its pages are two people's", () => {
    expect(sureOf([...TOP, ...HOME], [p("Patient: Zuri Madeup"), ...other])).toEqual([]);
  });

  it("holds its conditions and visits, too, where its pages are two people's", () => {
    const { finds } = paperOf(
      {
        lines: paper([
          [...TOP, h("Diagnoses"), p("Essential hypertension")],
          [p("Patient: Zuri Madeup"), h("Follow-up"), p("Dr. Ada Sample, 01/05/2027 10:30 AM")],
        ]),
        barcodes: [],
      },
      LISTS,
    );
    expect(finds.map(({ reading, doubt }) => [reading.values.part, doubt]).sort()).toEqual([
      ["condition", "unsure"],
      ["stay", "unsure"],
      ["visit", "unsure"],
    ]);
  });

  it("holds every row where its pages are two stays'", () => {
    expect(
      sureOf(
        [title("Discharge Instructions"), p("Admission Date: 06/14/2026"), ...HOME],
        [title("Discharge Instructions"), p("Admission Date: 11/02/2026"), ...other],
      ),
    ).toEqual([]);
  });

  it("takes one person's name written two ways as one", () => {
    expect(
      sureOf([...TOP, ...HOME], [h("Follow-up"), p("Patient: Fictional, Pia M. DOB: 02/03/1948")]),
    ).toEqual(["home Losartan", "home Furosemide"]);
  });
});

describe("words that may head the rows under them", () => {
  it.each(["Husband", "Held for now", "Comfort kit"])("holds what stands under them: %s", (line) => {
    expect(
      sureOf([
        ...TOP,
        h("Your medications"),
        p("furosemide 40 mg 1 tablet daily", line, "losartan 50 mg 1 tablet daily"),
      ]),
    ).not.toContain("home Losartan");
  });

  it("holds the doses of a table headed by a person", () => {
    expect(
      sureOf([
        ...TOP,
        h("Medications given"),
        p("Baby Girl Fictional:"),
        t(["Medication", "Dose", "Given"], ["cefazolin", "80 mg", "12/18/2026 9:00 PM"]),
      ]),
    ).toEqual([]);
  });
});

describe("a cell beside a medicine", () => {
  const withCell = (head: string, cell: string) =>
    sureOf([
      ...TOP,
      h("Discharge medications"),
      t(
        ["Medicine", "Dose", "How to take", head],
        ["losartan", "50 mg", "1 tablet daily", cell],
        ["furosemide", "40 mg", "1 tablet every morning", ""],
      ),
    ]);

  it.each([
    ["Comments", "resume after biopsy"],
    ["Comments", "start 12/26 if creatinine < 1.5"],
    ["Status", "Restart 1/2/2027"],
    ["For", "Husband"],
    ["Next dose", "ask Dr. Reyes first"],
  ])("holds its row where it may turn it: %s, %s", (head, cell) => {
    expect(withCell(head, cell)).not.toContain("home Losartan");
  });

  it.each([
    ["Status", "Continue"],
    ["Refills", "2"],
    ["For", "Blood pressure"],
  ])("leaves its row as it is: %s, %s", (head, cell) => {
    expect(withCell(head, cell)).toContain("home Losartan");
  });
});

describe("a table of doses", () => {
  const given = (...rows: string[][]) => sureOf([...TOP, h("Medications given"), t(...rows)]);

  it("holds a dose some of which was thrown away", () => {
    expect(
      given(
        ["Medication", "Dose", "Given", "Wasted"],
        ["fentanyl", "100 mcg", "12/18/2026 9:00 PM", "50 mcg"],
      ),
    ).toEqual([]);
  });

  it("holds a dose nobody signed for", () => {
    expect(
      given(
        ["Medication", "Dose", "Time", "Initials"],
        ["cefepime", "2 g", "12/18/2026 2100", "KT"],
        ["ondansetron", "4 mg", "12/17/2026 0800", ""],
      ),
    ).toEqual([DOSES[0]]);
  });
});

describe("a list under a heading of information", () => {
  it.each(["About your medicines", "Medicines brought from home", "Medication safety sheet"])(
    "is offered for a look, its stop too: %s",
    (heading) => {
      const { rows } = paperOf(
        {
          lines: level(
            paper([
              [
                ...TOP,
                h(heading),
                p("losartan 50 mg - 1 tablet daily", "STOP furosemide 40 mg", "Pills can roll."),
              ],
            ]),
          ),
          barcodes: [],
        },
        LISTS,
      );
      expect(rows.map(({ doubt, reading }) => [reading.values.name, !!doubt])).toEqual([
        ["Losartan", true],
        ["Furosemide", true],
      ]);
    },
  );
});

it.each([
  ["18:00", true],
  ["20:00", false],
])("a paper's row asks about a med time only near the one it says: Evening at %s", (time, asks) => {
  const passes = [{ id: "evening", name: "Evening", time, timing: null }];
  const { rows } = paperOf(
    {
      lines: level(
        paper([
          [
            title("Discharge Instructions"),
            h("Medications to take at home"),
            t(["Medication", "How to take"], ["Lisinopril 10 mg", "Take 1 tablet at bedtime"]),
          ],
        ]),
      ),
      barcodes: [],
    },
    { ...LISTS, passes },
  );
  expect(rows[0]?.reading.values.directions).toBe("Take 1 tablet at bedtime");
  expect(rows[0]?.reading.unsure.includes("directions")).toBe(asks);
});
