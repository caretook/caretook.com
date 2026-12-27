import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { PAPER_LISTS, paperListsOf } from "./paperLists.fixture";
import { dosesOf, momentsTyped } from "./paperMedicines";
import { givenMisses, givenRows } from "./paperScore";
import { paperOf, paperTarget } from "./paperTarget";
import { more, paper, PAPER_DRUGS, PAPERS, t, title, h, p } from "./papers.fixture";
import { PAPERS_REACH, REACH_DRUGS } from "./papersReach.fixture";
import { PAPERS_THIRD, THIRD_DRUGS } from "./papersThird.fixture";
import { FRESH_DRUGS, PAPERS_FRESH } from "./papersFresh.fixture";
import { HELDOUT_DRUGS, PAPERS_HELDOUT } from "./papersHeldout.fixture";
import { level } from "./scanText";

const HELDOUT_LISTS = paperListsOf(HELDOUT_DRUGS);
const FRESH_LISTS = paperListsOf(FRESH_DRUGS);
const THIRD_LISTS = paperListsOf(THIRD_DRUGS);
const REACH_LISTS = paperListsOf([...PAPER_DRUGS, ...REACH_DRUGS]);

const rowsOf = (lines: readonly ScanLine[]) =>
  paperTarget(PAPER_LISTS)
    .readRows({ lines: level(lines), barcodes: [] })
    .filter(({ reading }) => reading.values.part === "given");
const said = (text: string) => text.toLowerCase().replace(/\s+/g, " ");

/** Whether a row prints a day in words: its number, then its month's name, however long. */
const byWord = (own: string, day: string) =>
  /[a-z]/.test(day) && own.replace(/([a-z]{3})[a-z]*\.?/g, "$1").includes(day);

/** A moment as any paper here may print it: enough of it to find on the medicine's own row. */
const printedAs = (moment: string) => {
  const [day, time] = moment.split("T") as [string, string];
  const [, month, date] = day.split("-").map(Number) as [number, number, number];
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const two = (n: number) => String(n).padStart(2, "0");
  const words = [
    ["jan", "ene"],
    ["feb"],
    ["mar"],
    ["apr", "abr"],
    ["may"],
    ["jun"],
    ["jul"],
    ["aug", "ago"],
    ["sep"],
    ["oct"],
    ["nov"],
    ["dec", "dic"],
  ][month - 1]!;
  const days = [
    `${two(month)}/${two(date)}`,
    `${two(date)}/${two(month)}`,
    `${month}/${date}`,
    // In words: "3 de octubre", "Oct 3".
    ...words.flatMap((word) => [`${date} de ${word}`, `${date} ${word}`, `${word} ${date}`]),
  ];
  const half = `${hour % 12 || 12}:${two(minute)} ${hour < 12 ? "am" : "pm"}`;
  const times = [`${two(hour)}:${two(minute)}`, `${two(hour)}${two(minute)}`, half];
  return { days, times };
};

const SETS = [
  ...PAPERS.map((one) => [one.id, one, PAPER_LISTS] as const),
  ...PAPERS_HELDOUT.map((one) => [one.id, one, HELDOUT_LISTS] as const),
  ...PAPERS_FRESH.map((one) => [one.id, one, FRESH_LISTS] as const),
  ...PAPERS_THIRD.map((one) => [one.id, one, THIRD_LISTS] as const),
  ...PAPERS_REACH.map((one) => [one.id, one, REACH_LISTS] as const),
];

/**
 * What is read otherwise than written beside the paper, and why it stands: a paper not named reads as written.
 */
const OTHERWISE: Record<string, readonly string[]> = {
  // A fluid no list names was given: its row is offered for a look under the name as printed, where the
  // paper's writer wanted none.
  HeldEmergency: ["sodium chloride 0.9%"],
  // One giving prints a day and no time: the whole row is in doubt and logs nothing, where the paper's writer
  // wanted the others logged.
  // Losartan is for home too, and a note of it there is for a look.
  FreshHojaEgreso: ["Enoxaparin", "Losartan"],
  // A row with how often and no moment at all is offered for a look, where the paper's writer wanted none.
  FreshTransferOrders: ["Gabapentin", "Acetaminophen"],
  // Right, and held for a look: a cell says something beside the dose that the gate doesn't know, or an amount
  // stands in the name's own cell twice over ("0.9% 1,000 mL").
  FreshGridGoingHome: ["Sodium chloride"],
  ThirdClinicAfterVisit: ["Cyanocobalamin"],
  ThirdUrgentCareSpanish: ["Ketorolac"],
  ThirdSurgeryCenter: ["Acetaminophen", "Celecoxib", "Cefazolin", "Fentanyl"],
  // The third set, 16 of its 33 rows right unseen, then fitted by kind of miss. What is left: a row the paper
  // gives no moment for, and names in Spanish no list spells, offered as printed.
  ThirdRehabDischarge: ["Melatonin"],
  ThirdInformeAlta: ["Acetaminophen", "Paracetamol", "Albuterol", "Salbutamol"],
};

describe("medicines given during the stay", () => {
  it.each(SETS)("reads %s as written beside it", (id, one, lists) => {
    const misses = givenMisses(one, givenRows(one, lists), lists);
    if (process.env.PAPERS_TABLE === "1")
      process.stderr.write(`\nGIVEN ${id}: ${misses.join("\nGIVEN    ")}\n`);
    expect(misses.filter((miss) => !(OTHERWISE[id] ?? []).some((known) => miss.includes(known)))).toEqual([]);
  });

  it.each(SETS)("logs for %s only moments printed on the medicine's own row", (_, one, lists) => {
    const all = said(one.lines.map((line) => line.text).join("\n"));
    for (const row of givenRows(one, lists)) {
      const own = said(row.source);
      for (const moment of dosesOf(row.reading)) {
        const { days, times } = printedAs(moment);
        // Four digits of a strength or a year are no printed time.
        const clock = own.replace(
          /\b\d{4}\s?(?:mg|mcg|ml|g|units?)\b|(?<=[a-z]{3} \d{1,2},? |[/-])20\d{2}/g,
          "",
        );
        expect(times.some((time) => clock.includes(time))).toBe(true);
        // A grid prints the day in its column's heading, over the row.
        expect(days.some((day) => own.includes(day) || all.includes(day) || byWord(own, day))).toBe(true);
      }
    }
  });

  it("reads a row cut by a page's end as one medicine's", () => {
    const head = ["Medication", "Dose", "Route", "Frequency", "First given", "Last given"];
    const rows = rowsOf(
      paper(
        [
          [
            title("Discharge Instructions"),
            p("Admitted: 12/18/2026", "Discharged: 12/21/2026"),
            h("Medications given during your stay"),
            t(head, ["ceftriaxone", "1 g", "IV", "every 24 hours", "12/18/2026 9:00 PM", ""]),
          ],
          [
            more(
              ["ceftriaxone", "1 g", "IV", "every 24 hours", "12/18/2026 9:00 PM", "12/20/2026 9:00 PM"],
              ["", "", "", "", "", "12/20/2026 9:00 PM"],
            ),
          ],
        ],
        ["Cedar Hill Example Hospital"],
        "Sampleton, Ana",
      ),
    );
    expect(rows).toHaveLength(1);
    expect(dosesOf(rows[0]!.reading)).toEqual(["2026-12-18T21:00", "2026-12-20T21:00"]);
  });

  /** What is read of one line among the doses given: its moments, and whether it waits for a look. */
  const lineOf = (...texts: string[]) =>
    rowsOf(
      [
        "Discharge Instructions",
        "Admitted: 12/18/2026",
        "Discharged: 12/21/2026",
        "Medications given during your stay",
        ...texts,
      ].map((text) => ({ text })),
    ).map(({ reading, doubt }) => ({ doses: dosesOf(reading), read: reading.values, sure: !doubt }));

  it.each([
    // Read whole where each time has its day.
    ["Metoprolol tartrate 25 mg by mouth given 12/20/2026 0900, 12/20/2026 2100", 2, true],
    ["Metoprolol tartrate 25 mg by mouth given 12/20/2026 0900 2100", 2, true],
    // A time whose day isn't printed beside it: read, and asked about.
    ["Metoprolol tartrate 25 mg by mouth given 12/20/2026 at 0900 and 2100", 2, false],
    ["Metoprolol tartrate 25 mg by mouth 12/19 0900, 1400, 2100", 3, false],
    ["Metoprolol tartrate 25 mg by mouth 12/18 2100, 12/19 0900, 2100", 3, false],
    ["Metoprolol tartrate 25 mg by mouth given 12/20/2026 at 0900 y 2100", 2, false],
    // A number nothing accounts for.
    ["Metoprolol tartrate 25 mg by mouth given 12/20/2026 0900, 2100 IV", 1, false],
    ["Metoprolol tartrate 25 mg by mouth given 12/20/2026 9:00 AM, given again at 7:10 PM", 1, false],
  ])("never drops a printed time from a sure row: %s", (text, times, sure) => {
    const [row, ...more] = lineOf(text);
    expect(more).toEqual([]);
    expect((row!.read.times ?? row!.read.first)!.split(" ")).toHaveLength(times);
    expect(row!.sure).toBe(sure);
  });

  it.each([
    "Ondansetron 4 mg IV 12/19/2026 6:40 AM - vomited, repeat at 7:10 AM",
    "Ondansetron 4 mg IV 12/19/2026 6:40 AM refused, given again at 7:10 AM",
    "Ondansetron 4 mg IV was hung 12/19/2026 6:40 AM. You felt better after it.",
  ])("a line that names a medicine and a time always makes a row, to look at: %s", (text) => {
    expect(lineOf(text)).toMatchObject([{ read: { name: "Ondansetron" }, sure: false }]);
  });

  it("holds a table's row whose other columns print a time nobody read", () => {
    const row = (cells: string[]) =>
      rowsOf(
        paper(
          [
            [
              title("Discharge Instructions"),
              p("Admitted: 12/18/2026", "Discharged: 12/21/2026"),
              h("Medications given during your stay"),
              t(["Medication", "Dose", "Route", "Time given"], cells),
            ],
          ],
          ["Cedar Hill Example Hospital"],
          "Sampleton, Ana",
        ),
      ).map(({ doubt }) => !doubt);
    expect(row(["ondansetron", "4 mg", "IV", "12/19/2026 0900, 12/19/2026 1400"])).toEqual([true]);
    expect(row(["ondansetron", "4 mg 1400", "IV", "12/19/2026 0900"])).toEqual([false]);
    expect(row(["ondansetron 12/19/2026 1400", "4 mg", "IV", "12/19/2026 0900"])).toEqual([false]);
  });

  it("logs one dose for the same first and last moment, and none for the next one due", () => {
    const rows = rowsOf(
      [
        "Discharge Instructions",
        "Admitted: 12/18/2026",
        "Discharged: 12/21/2026",
        "Medications given",
        "ondansetron 4 mg IV, first dose 12/19/2026 6:40 AM, last dose 12/19/2026 6:40 AM",
        "heparin 5,000 units, last dose 12/20/2026 9:00 PM, next dose due 12/21/2026 5:00 AM",
      ].map((text) => ({ text })),
    );
    expect(rows.map(({ reading }) => dosesOf(reading))).toEqual([["2026-12-19T06:40"], ["2026-12-20T21:00"]]);
  });

  it("never gives a medicine the times of a line under it that names another, listed or not", () => {
    const rows = rowsOf(
      [
        "Discharge Instructions",
        "Medications given in the hospital",
        "ceftriaxone 1 g IV: 12/19/2026 6:00 AM",
        "zorbitane 5 mg IV: 12/19/2026 8:00 AM",
        "Your lab draw was 12/19/2026 9:00 AM",
        "first walk in the hall 12/19/2026 10:00 AM",
      ].map((text) => ({ text })),
    );
    const said = rows.map(({ reading }) => [
      reading.values.name ?? reading.values.nameRead,
      dosesOf(reading),
    ]);
    expect(said).toEqual([
      ["Ceftriaxone", ["2026-12-19T06:00"]],
      ["zorbitane", ["2026-12-19T08:00"]],
    ]);
  });

  it("takes a number for a time only where one is printed: never a strength, a year or an order's end", () => {
    const read = (...blocks: Parameters<typeof paper>[0][number]) =>
      rowsOf(paper([[title("After Visit Summary"), p("Visit date: 12/18/2026"), ...blocks]])).map(
        ({ doubt, reading }) => [reading.values.name, dosesOf(reading), !doubt],
      );
    const today = h("Medications given today");
    expect(read(today, p("acetaminophen 1000 mg by mouth 9:15 PM", "ceftriaxone 1000 mg IM"))).toEqual([
      ["Acetaminophen", ["2026-12-18T21:15"], true],
      ["Ceftriaxone", [], false],
    ]);
    const given = h("Medications given during your visit");
    expect(
      read(
        given,
        t(
          ["Medication", "Dose", "Route", "First given", "Last given"],
          ["ceftriaxone", "1 g", "IV", "Dec 18, 2026 9:15 PM", "Dec 18, 2026, 11:15 PM"],
          ["ondansetron", "4 mg", "IV", "Dec 18, 9:00 PM", "12/18/2026, 2130"],
        ),
      ),
    ).toEqual([
      ["Ceftriaxone", ["2026-12-18T21:15", "2026-12-18T23:15"], true],
      ["Ondansetron", ["2026-12-18T21:00", "2026-12-18T21:30"], true],
    ]);
    expect(
      read(
        given,
        t(
          ["Medication", "Dose", "Route", "Started", "Stopped"],
          ["ceftriaxone", "1 g", "IV", "12/18/2026 9:00 PM", "12/21/2026 11:32 AM"],
        ),
      ),
    ).toEqual([["Ceftriaxone", ["2026-12-18T21:00"], false]]);
  });

  it("keeps a stay's orders apart from the doses given and the list for home, in every order of the three", () => {
    const given = [
      h("Doses given"),
      t(["Medicine", "Dose", "Route", "Given"], ["ceftriaxone", "1 g", "IV", "12/18/2026 9:00 PM"]),
    ];
    const orders = (...times: [string, string]) => [
      h("INPATIENT MEDICATION ORDERS"),
      t(
        ["Medication", "Dose", "Route", "Frequency", "Start", "End"],
        ["enoxaparin", "40 mg", "under the skin", "daily", ...times],
        ["furosemide", "20 mg", "IV", "twice a day", ...times],
      ),
    ];
    const home = [
      h("Medicines to take at home"),
      t(
        ["Medicine", "Strength", "How to take", "Status"],
        ["furosemide", "40 mg", "1 tablet once a day", "Changed"],
        ["pantoprazole", "40 mg", "1 tablet before breakfast", "New"],
      ),
    ];
    for (const times of [
      ["12/18/2026 8:00 PM", "12/21/2026 11:32 AM"],
      ["12/18/2026 2000", "12/21/2026 1132"],
    ] as [string, string][])
      for (const order of [
        [given, orders(...times), home],
        [given, home, orders(...times)],
        [orders(...times), given, home],
        [home, orders(...times), given],
      ]) {
        const top = [title("Discharge Instructions"), p("Admitted: 12/18/2026", "Discharged: 12/21/2026")];
        const rows = paperOf(
          { lines: level(paper([[...top, ...order.flat()]])), barcodes: [] },
          PAPER_LISTS,
        ).rows.map(({ reading }) => reading);
        const atHome = rows.filter(({ values }) => values.part === "home");
        expect(atHome.map(({ values }) => [values.name, values.strength, values.said]).sort()).toEqual([
          ["Furosemide", "40 mg", "change"],
          ["Pantoprazole", "40 mg", "new"],
        ]);
        // An order is no proof of a dose: what was only ordered is no row of what was given.
        const there = rows.filter(({ values }) => values.part === "given");
        expect(there.map((one) => [one.values.name, dosesOf(one)])).toEqual([
          ["Ceftriaxone", ["2026-12-18T21:00"]],
        ]);
      }
  });

  it("takes from a stay's orders only the row that says itself it was given", () => {
    const rows = rowsOf(
      paper([
        [
          title("Discharge Instructions"),
          p("Admitted: 12/18/2026", "Discharged: 12/21/2026"),
          h("Hospital orders"),
          t(
            ["Medication", "Dose", "Route", "Start", "End", "Status", "Last given"],
            [
              "ceftriaxone",
              "1 g",
              "IV",
              "12/18/2026 9:00 PM",
              "12/20/2026 9:00 PM",
              "Completed",
              "12/20/2026 8:55 PM",
            ],
            [
              "enoxaparin",
              "40 mg",
              "under the skin",
              "12/18/2026 8:00 PM",
              "12/21/2026 9:00 AM",
              "Discontinued",
              "",
            ],
            ["ondansetron", "4 mg", "IV", "12/18/2026 8:00 PM", "12/21/2026 9:00 AM", "Not given", ""],
          ),
        ],
      ]),
    );
    expect(rows.map(({ reading }) => [reading.values.name, dosesOf(reading)])).toEqual([
      ["Ceftriaxone", ["2026-12-20T20:55"]],
    ]);
  });

  it("gives no dose a day on a paper that prints none", () => {
    const rows = rowsOf(
      paper([
        [
          title("After Visit Summary"),
          h("Medications given today"),
          p("ketorolac 30 mg IV 9:15 PM", "ondansetron 4 mg IV 9:20 PM, 11:20 PM"),
        ],
      ]),
    );
    expect(rows.map(({ doubt, reading }) => [reading.values.name, dosesOf(reading), !doubt])).toEqual([
      ["Ketorolac", [], false],
      ["Ondansetron", [], false],
    ]);
  });

  it("takes moments as a person types them, and as a row holds them", () => {
    expect(momentsTyped("12/18/2026 9:15 PM, 12/19/2026 6:00 AM")).toBe("2026-12-18T21:15 2026-12-19T06:00");
    expect(momentsTyped("2026-12-18T21:15 2026-12-19T06:00")).toBe("2026-12-18T21:15 2026-12-19T06:00");
    expect(momentsTyped("9:15 PM", { from: "2026-12-18", to: "2026-12-18" })).toBe("2026-12-18T21:15");
    expect(momentsTyped("9:15 PM")).toBe("21:15");
    expect(momentsTyped("5/12/2026 9:15 PM")).toBe("2026-05-12T21:15");
    expect(momentsTyped("5/12/2026 9:15 p. m., 18 dic 2026 11:15 p.\u00a0m.", undefined, true)).toBe(
      "2026-12-05T21:15 2026-12-18T23:15",
    );
  });

  it("never lends the time in one sentence to the medicine the next one names", () => {
    const rows = rowsOf(
      [
        "Visit Summary",
        "Medications given",
        "ondansetron 4 mg by mouth 05/12/2027 3:10 PM",
        "You came in with back pain. You were given ketorolac 30 mg IV at",
        "4:05 PM and felt better. We also gave you 2 mg of morphine.",
      ].map((text) => ({ text })),
    );
    const morphine = rows.find(({ reading }) => reading.values.name === "Morphine");
    expect(morphine).toMatchObject({ doubt: "unsure", reading: { values: { amount: "2 mg" } } });
    expect(dosesOf(morphine!.reading)).toEqual([]);
  });

  describe("a printed dose never leaves a row that opens ticked", () => {
    const read = (...lines: string[]) =>
      rowsOf(
        paper([
          [
            title("Discharge Summary"),
            p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
            h("Medications given during your stay"),
            p(...lines),
          ],
        ]),
      ).map(({ doubt, reading }) => [!doubt, dosesOf(reading)]);
    const one = "ceftriaxone 2 g IV 12/18/2026 0900";

    it("opens ticked with nothing else printed", () => {
      expect(read(one)).toEqual([[true, ["2026-12-18T09:00"]]]);
    });

    it.each([
      ["Repeat 12/19/2026 2100"],
      ["Repeated at 9:00 PM"],
      ["Also 12/19/2026 2100"],
      ["Next dose given 12/19/2026 2100"],
      ["Repetida 12/19/2026 2100"],
    ])("holds the medicine over a line with a time: %s", (line) => {
      expect(read(one, line)).toEqual([[false, ["2026-12-18T09:00"]]]);
    });

    it.each([
      ["ceftriaxone 25 mg 12/18/2026 0900 25 mg, 2100 25 mg"],
      ["ceftriaxone 2 g IV 12/18/2026 0900 2 g 1400 2 g 2100"],
      ["ceftriaxone 1 g IV given 12/18/2026 0900 1 g 2100"],
      ["ceftriaxone 1 g IV 12/18/2026 0900 every 12 hours 2100"],
      ["ceftriaxone 1 g IV 12/18/2026 0900/2100"],
    ])("counts the times as printed, whatever stands between them: %s", (line) => {
      const rows = read(line);
      expect(rows).toHaveLength(1);
      expect(rows[0]![0]).toBe(false);
    });

    it("keeps a medicine with one dose given and one held, in a table and a line", () => {
      const row = (heads: string[], ...cells: string[]) =>
        rowsOf(
          paper([
            [
              title("Discharge Summary"),
              p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
              h("Medications given during your stay"),
              t(heads, cells, ["heparin", "5,000 units", ...cells.slice(2).map(() => "12/18/2026 1400")]),
            ],
          ]),
        )
          .filter(({ reading }) => reading.values.name === "Ceftriaxone")
          .map(({ doubt }) => !!doubt);
      const heads = ["Medication", "Dose", "Given"];
      for (const when of [
        "12/18/2026 9:00 AM, 9:00 PM held",
        "12/18/2026 0900, 2100 held",
        "12/18/2026 9:00 AM, 12/18/2026 9:00 PM refused",
      ])
        expect(row(heads, "ceftriaxone", "1 g", when)).toEqual([true]);
      expect(row([...heads, "Comments"], "ceftriaxone", "1 g", "12/18/2026 0900", "2100 held")).toEqual([
        true,
      ]);
      expect(read("ceftriaxone 1 g IV 12/18/2026 9:00 AM, 9:00 PM held").map(([sure]) => sure)).toEqual([
        false,
      ]);
      for (const when of ["12/18/2026 9:00 AM, evening dose held", "12/18/2026, 12/19/2026 held"])
        expect(row(heads, "ceftriaxone", "1 g", when)).toEqual([true]);
      const comments = [...heads, "Comments"];
      expect(row(comments, "ceftriaxone", "1 g", "12/18/2026 0900", "Evening dose held, low BP")).toEqual([
        true,
      ]);
      // Never given, its time printed: to look at, never ticked. With no day or time at all: no row.
      expect(row(heads, "ceftriaxone", "1 g", "12/18/2026 9:00 PM held")).toEqual([true]);
      expect(row(heads, "ceftriaxone", "1 g", "Held")).toEqual([]);
    });

    it("takes the first and the last with nothing between them", () => {
      expect(read("ceftriaxone 2 g IV first 12/18/2026 0900 last 12/19/2026 2100")).toEqual([
        [true, ["2026-12-18T09:00", "2026-12-19T21:00"]],
      ]);
    });

    it("reads May as the month before a day", () => {
      expect(read("ceftriaxone 2 g IV May 1, 2026 9:00 AM")[0]![1]).toEqual(["2026-05-01T09:00"]);
    });

    it.each([["12/18/2026 2100 0300"], ["12/18/2026 9:00 & 9:30 PM"]])("asks about %s", (when) => {
      expect(read(`ceftriaxone 2 g IV ${when}`)[0]![0]).toBe(false);
    });

    it("keeps a time that ends its page", () => {
      const rows = rowsOf(
        paper([
          [title("Discharge Summary"), h("Medications given during your stay"), p(one, "2100")],
          [h("Follow-up"), p("See your doctor in a week.")],
        ]),
      );
      expect(rows.map(({ doubt }) => !doubt)).toEqual([false]);
    });
  });

  it("gives no dose for a value in doubt until it is typed", () => {
    const [paper1] = PAPERS;
    const heparin = givenRows(paper1!, PAPER_LISTS).find(({ reading }) => reading.values.name === "Heparin")!;
    expect(heparin.reading.unsure).toEqual(["first", "last"]);
    expect(dosesOf(heparin.reading)).toEqual([]);
    expect(
      dosesOf({ values: { ...heparin.reading.values, first: "2026-12-18T22:00", last: "" }, unsure: [] }),
    ).toEqual(["2026-12-18T22:00"]);
  });

  it("puts how it was given into the directions, as printed", () => {
    const [paper1] = PAPERS;
    const [ceftriaxone] = givenRows(paper1!, PAPER_LISTS);
    expect(ceftriaxone!.reading.values.directions).toBe("1 g IV every 24 hours");
  });
});
