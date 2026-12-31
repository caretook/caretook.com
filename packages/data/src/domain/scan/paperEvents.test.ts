import type { Item } from "./papers.fixture";

import { describe, expect, it } from "vitest";
import { paperEvents } from "./paperEvents";
import { paperDates, paperStay } from "./paperMoment";
import { paperParts } from "./paperParts";
import { h, p, paper, PAPERS, t, title } from "./papers.fixture";
import { PAPERS_FRESH } from "./papersFresh.fixture";
import { PAPERS_THIRD } from "./papersThird.fixture";

// The stay a paper is about, its visits and what it says to book, over made-up papers. Nobody here is real.

const readLines = (lines: Parameters<typeof paperDates>[0]) => {
  const parts = paperParts({ lines: [...lines], barcodes: [] });
  const foreign = paperDates(lines, false);
  return paperEvents(parts, { stay: paperStay(parts, foreign), foreign }).map(
    ({ reading, doubt, byField }) => ({
      ...reading.values,
      ...(doubt && { doubt }),
      ...(byField && { asked: reading.unsure }),
    }),
  );
};
const fixture = (id: string) =>
  readLines([...PAPERS, ...PAPERS_FRESH, ...PAPERS_THIRD].find((one) => one.id === id)!.lines);
const read = (...items: Item[]) => readLines(paper([items]));
const next = (...lines: string[]) =>
  read(title("After Visit Summary"), p("Date of visit: 12/21/2026"), h("Follow-up"), p(...lines));

describe("a paper's stay", () => {
  it("runs between the moments its own labels print, in a hospital or an emergency room", () => {
    expect(fixture("DischargeTable")[0]).toEqual({
      part: "stay",
      name: "hospital",
      from: "2026-12-18T15:40",
      to: "2026-12-21T11:15",
    });
    expect(fixture("EmergencyVisit")[0]).toMatchObject({
      part: "stay",
      name: "emergency",
      from: "2026-10-03T21:47",
      to: "2026-10-04T01:12",
    });
    expect(fixture("AltaHospital")[0]).toMatchObject({ name: "hospital", from: "2026-09-14T16:20" });
  });

  it("names its hospital where the paper does", () => {
    expect(fixture("DischargeGrid")[0]).toMatchObject({ where: "Thornwood Example General Hospital" });
  });

  it("is none for a visit's one day, or a home where somebody lives", () => {
    for (const id of ["AfterVisit", "Orders", "ResumenVisita", "FreshTransferOrders", "ThirdRehabDischarge"])
      expect(fixture(id).filter(({ part }) => part === "stay")).toEqual([]);
  });

  it("with no last day, or going on to another place than home, waits for a look", () => {
    const stay = (...lines: string[]) => read(title("Discharge Instructions"), p(...lines))[0];
    expect(stay("Admitted: 12/18/2026 3:40 PM")).toMatchObject({ from: "2026-12-18T15:40", doubt: "unsure" });
    expect(
      stay("Admitted: 12/18/2026", "Discharged: 12/21/2026", "Discharged to: skilled nursing facility"),
    ).toMatchObject({ to: "2026-12-21", doubt: "unsure" });
  });

  it("that ends in a nursing home, or began in one, is still the hospital's; a home's own paper is none", () => {
    const stays = (...lines: string[]) =>
      read(title("Discharge Instructions"), p("Admitted: 12/18/2026", "Discharged: 12/21/2026", ...lines));
    for (const where of [
      "Discharged to: nursing home",
      "Discharged 12/21/2026 to nursing home",
      "Discharge disposition: Nursing home",
      "Admitted from: nursing home",
      "Alta a asilo",
      "Discharged to\nNursing home",
      "Discharge location: nursing home",
      "Discharged in stable condition to nursing home",
    ])
      expect(stays(...where.split("\n")), where).toEqual([
        expect.objectContaining({ part: "stay", from: "2026-12-18", to: "2026-12-21", doubt: "unsure" }),
      ]);
    for (const own of [
      "Example Nursing Home",
      "Facility: Example House",
      "Discharged to: home Facility: Elm",
    ])
      expect(stays(own), own).toEqual([]);
  });
});

describe("a paper's visits", () => {
  it("have the day, the time, whom and where as printed", () => {
    expect(fixture("FreshStartStopDischarge").filter(({ part }) => part === "visit")).toEqual([
      {
        part: "visit",
        name: "Ines Madeup, MD (Primary Care)",
        when: "2026-09-24T10:20",
        who: "Ines Madeup, MD",
        where: "Example Primary Care, 218 Sample Street, Suite 3",
      },
      { part: "visit", name: "Heart Failure Clinic", when: "2026-09-30T13:00" },
      {
        part: "visit",
        name: "Lab work (basic metabolic panel) at any Example lab, no appointment needed",
        when: "2026-09-21",
      },
    ]);
  });

  it("read a table by its cells, and no row of its heads", () => {
    expect(
      read(
        title("After Visit Summary"),
        p("Date of visit: 12/21/2026"),
        h("Follow-up appointments"),
        t(["With", "When", "Where"], ["Dr. Ada Sample", "01/05/2027 10:30 AM", "Example Heart Clinic"]),
      ),
    ).toEqual([
      {
        part: "visit",
        name: "Dr. Ada Sample",
        when: "2027-01-05T10:30",
        who: "Dr. Ada Sample",
        where: "Example Heart Clinic",
      },
    ]);
  });

  it("whose day is printed with no year is asked, but where its weekday tells the year", () => {
    expect(next("Dr. Sample on January 5 at 10:30 AM")).toEqual([
      expect.objectContaining({ when: "2027-01-05T10:30", doubt: "unsure", asked: ["when"] }),
    ]);
    expect(next("Dr. Sample on Tuesday, January 5 at 10:30 AM")[0]).not.toHaveProperty("doubt");
  });
});

describe("a visit's hour under its day", () => {
  const lines = ["Dr. Ada Sample", "01/05/2027"];
  const ada = { part: "visit", name: "Dr. Ada Sample", who: "Dr. Ada Sample" };

  it("is that visit's, and what follows it still is too", () => {
    for (const hour of ["10:30 AM", "Time: 10:30 AM", "10:30 AM - 11:00 AM"])
      expect(next(...lines, hour), hour).toEqual([{ ...ada, when: "2027-01-05T10:30" }]);
    expect(next(...lines, "10:30 AM", "14 Sample Street", "Dr. Ola Fenn", "01/12/2027", "2:00 PM")).toEqual([
      { ...ada, when: "2027-01-05T10:30", where: "14 Sample Street" },
      { part: "visit", name: "Dr. Ola Fenn", who: "Dr. Ola Fenn", when: "2027-01-12T14:00" },
    ]);
    expect(next("01/05/2027", "10:30 AM with Dr. Ada Sample")).toEqual([
      expect.objectContaining({ who: "Dr. Ada Sample", when: "2027-01-05T10:30" }),
    ]);
  });

  it("is asked where other words stand with it, and is never taken from another's line", () => {
    expect(next(...lines, "Arrive at 10:15 AM")).toEqual([
      { ...ada, when: "2027-01-05", doubt: "unsure", asked: ["when"] },
    ]);
    expect(next(...lines, "Example Clinic, 10:30 AM")).toEqual([
      { ...ada, when: "2027-01-05T10:30", where: "Example Clinic", doubt: "unsure", asked: ["when"] },
    ]);
    expect(next(...lines, "Example Clinic, open 8:00 AM to 5:00 PM")[0]).toMatchObject({
      when: "2027-01-05",
    });
    expect(next(...lines, "Dr. Ola Fenn 2:00 PM", "01/12/2027")[0]).toEqual({ ...ada, when: "2027-01-05" });
    expect(next("Cardiology", "01/05/2027", "10:30 AM Dr. Ada Sample")[0]).toEqual({
      part: "visit",
      name: "Cardiology",
      when: "2027-01-05",
    });
    expect(next(...lines, "Example Clinic", "8:00 AM - 5:00 PM")[0]).toMatchObject({ asked: ["when"] });
    // One printed with its hour keeps it.
    expect(next("Dr. Ada Sample 01/05/2027 9:00 AM", "10:30 AM")[0]).toMatchObject({
      when: "2027-01-05T09:00",
    });
  });
});

describe("a visit's hour in a line that names its own person again", () => {
  it("is asked, and the person is no part of the place", () => {
    for (const again of ["Dr. Ada Sample", "Dr. Sample", "Ada Sample, MD"])
      expect(next("Dr. Ada Sample 01/05/2027", `10:30 AM at Example Clinic with ${again}`), again).toEqual([
        {
          part: "visit",
          name: "Dr. Ada Sample",
          who: "Dr. Ada Sample",
          when: "2027-01-05T10:30",
          where: "Example Clinic",
          doubt: "unsure",
          asked: ["when"],
        },
      ]);
    // Wherever the name stands, with its letters.
    for (const line of [
      "10:30 AM with Dr. Ada Sample at Example Clinic",
      "10:30 AM at Example Clinic with Dr. Ada Sample, MD",
      "Dr. Ada Sample, MD, Example Clinic, 10:30 AM",
      "With Dr. Ada Sample at Example Clinic",
    ])
      expect(next("Dr. Ada Sample 01/05/2027", line)[0], line).toMatchObject({ where: "Example Clinic" });
    // Letters that begin the place's own name stay with it.
    for (const [line, where] of [
      ["10:30 AM, Dr. Ada Sample, MD Anderson Example Center", "MD Anderson Example Center"],
      ["10:30 AM, Ada Sample, MD Anderson Example Center", "MD Anderson Example Center"],
      ["10:30 AM, Dr. Ada Sample, MD, PT Center of Example", "PT Center of Example"],
      ["10:30 AM, Dr. Ada Sample, M.D. Example Clinic", "Example Clinic"],
    ] as const)
      expect(next("Dr. Ada Sample 01/05/2027", line)[0], line).toMatchObject({ where });
    // Half of a double surname is the same person.
    expect(next("Dr. Sample-Fenn 01/05/2027", "10:30 AM at Example Clinic with Dr. Fenn")[0]).toMatchObject({
      when: "2027-01-05T10:30",
      where: "Example Clinic",
      asked: ["when"],
    });
    expect(next("Dr. Fenn 01/05/2027", "10:30 AM at Example Clinic with Dr. Do")[0]).toMatchObject({
      when: "2027-01-05",
    });
    expect(next("Dr. Ada Sample 01/05/2027", "10:30 AM at Example Clinic with Dr. Ola Fenn")[0]).toEqual({
      part: "visit",
      name: "Dr. Ada Sample",
      who: "Dr. Ada Sample",
      when: "2027-01-05",
    });
  });
});

describe("several visits in one sentence", () => {
  const ada = { who: "Dr. Ada Sample", when: "2027-01-05T10:30" };
  const ola = { who: "Dr. Ola Fenn", when: "2027-01-12T14:00" };

  it("are each their own where each has its day and its words", () => {
    for (const between of ["; ", " and ", ", and ", ", "]) {
      const line = `Dr. Ada Sample on 01/05/2027 at 10:30 AM${between}Dr. Ola Fenn on 01/12/2027 at 2 PM`;
      const visits = next(line);
      expect(visits, line).toMatchObject([ada, ola]);
      expect(
        visits.some((one) => "doubt" in one),
        line,
      ).toBe(false);
    }
  });

  it("are parted at the comma between them, whatever commas each has of its own", () => {
    const [first, second] = ["2027-01-05T10:30", "2027-01-12T14:00"];
    const DAYS = [
      ["on Tuesday, January 5, 2027 at 10:30 AM", "on Tuesday, January 12, 2027 at 2:00 PM"],
      ["on 01/05/2027 at 10:30 AM", "on 01/12/2027 at 2:00 PM"],
      [", 01/05/2027 at 10:30 AM", ", 01/12/2027 at 2:00 PM"],
      [", January 5, 2027, 10:30 AM", ", January 12, 2027, 2:00 PM"],
    ] as const;
    const WHO = [
      ["Cardiology", "Neurology"],
      ["Dr. Ada Sample, Cardiology", "Dr. Ola Fenn, Neurology"],
      ["Ada Sample, MD", "Ola Fenn, MD"],
    ] as const;
    for (const [one, other] of DAYS)
      for (const [ada, ola] of WHO)
        for (const between of [", ", "; ", " and ", ", and "]) {
          const line = `${ada} ${one}${between}${ola} ${other}`.replaceAll(" ,", ",");
          const visits = next(line);
          expect(visits, line).toMatchObject([
            { name: ada, when: first },
            { name: ola, when: second },
          ]);
          expect(
            visits.some((visit) => "doubt" in visit),
            line,
          ).toBe(false);
        }
  });

  it("are two where two people have one day, with an hour or none", () => {
    const line = "Dr. Ada Sample on 01/05/2027 and Dr. Ola Fenn on 01/05/2027";
    expect(next(line)).toMatchObject([
      { who: "Dr. Ada Sample", when: "2027-01-05" },
      { who: "Dr. Ola Fenn", when: "2027-01-05" },
    ]);
    expect(next(`${line} at 2:00 PM`)).toMatchObject([
      { who: "Dr. Ada Sample", when: "2027-01-05" },
      { who: "Dr. Ola Fenn", when: "2027-01-05T14:00" },
    ]);
    // A surname that is also letters after a name.
    expect(next("Dr. Do on 01/05/2027 and Dr. Fenn on 01/05/2027")).toMatchObject([
      { who: "Dr. Do" },
      { who: "Dr. Fenn" },
    ]);
    // A town and its state are nobody.
    for (const town of ["Silver Spring, MD", "Silver Spring, MD 20901"])
      expect(
        next(`Dr. Ada Sample on Tuesday, January 5, 2027 (01/05/2027) at 10:30 AM, ${town}`)[0],
      ).not.toHaveProperty("doubt");
    // One person said two ways, with the day said twice, is one visit.
    const once = next("Dr. Sample on January 5, 2027 (01/05/2027) at 10:30 AM with Ada Sample, MD");
    expect(once).toHaveLength(1);
    expect(once[0]).not.toHaveProperty("doubt");
  });

  it("are two on one day where the second's letters are a state too: sure where nothing says a town", () => {
    const sure = [{ when: "2027-01-05" }, { when: "2027-01-05" }];
    // A town and its state look the same: that one waits for a look.
    const maybe = [{ when: "2027-01-05" }, { when: "2027-01-05", doubt: "unsure" }];
    for (const [line, visits] of [
      ["Dr. Ada Sample 01/05/2027, Ola Fenn, MD, 01/05/2027", maybe],
      ["Ada Sample, MD, 01/05/2027, Ola Fenn, PA, 01/05/2027", maybe],
      ["01/05/2027 with Ada Sample, MD; 01/05/2027, Ola Fenn, MD", maybe],
      ["Dr. Ada Sample 01/05/2027, Silver Spring, MD, 01/05/2027", maybe],
      ["Dr. Ada Sample 01/05/2027, Ola Fenn, DO, 01/05/2027", sure],
      ["Dr. Ada Sample on 01/05/2027; Ola Fenn, MD on 01/05/2027", sure],
      ["01/05/2027 with Ada Sample, MD; 01/05/2027 with Ola Fenn, PA", sure],
      ["Dr. Ada Sample 01/05/2027, Dr. Ola Fenn, MD, 01/05/2027", sure],
    ] as const) {
      const read = next(line);
      expect(read, line).toMatchObject(visits);
      expect(
        read.map((one) => "doubt" in one),
        line,
      ).toEqual(visits.map((one) => "doubt" in one));
    }
    // With an hour of its own too.
    expect(next("Dr. Ada Sample 01/05/2027, Ola Fenn, MD, 01/05/2027 at 2:00 PM")).toMatchObject([
      { who: "Dr. Ada Sample", when: "2027-01-05" },
      { who: "Ola Fenn, MD", when: "2027-01-05T14:00", doubt: "unsure" },
    ]);
  });

  it("are two for two people who share half a surname", () => {
    expect(next("Dr. Sample-Fenn, 01/05/2027; Dr. Fenn, 01/05/2027 at 2:00 PM")).toMatchObject([
      { who: "Dr. Sample-Fenn", when: "2027-01-05" },
      { who: "Dr. Fenn", when: "2027-01-05T14:00" },
    ]);
    // With and without its hyphen it is one name.
    expect(next("Dr. Sample-Fenn, 01/05/2027; Dr. Sample Fenn, 01/05/2027")).toHaveLength(1);
  });

  it("wait for a look where the words don't say whose each day is", () => {
    for (const line of [
      "Dr. Ada Sample on 01/05/2027 and 01/12/2027",
      "Physical therapy 01/05/2027 to 01/12/2027",
      "Physical therapy on 01/05/2027 at 9:00 AM and again on 01/12/2027 at 9:00 AM",
    ])
      expect(next(line), line).toEqual([
        expect.objectContaining({ when: expect.stringContaining("2027-01-05") as string, doubt: "unsure" }),
      ]);
    // One day said twice is one visit.
    expect(next("Dr. Ada Sample on January 5, 2027 (01/05/2027) at 10:30 AM")[0]).not.toHaveProperty("doubt");
    // A day whose year nothing tells is a day all the same.
    expect(
      read(
        title("After Visit Summary"),
        h("Follow-up"),
        p("Dr. Ada Sample on January 5 and Dr. Ola Fenn on January 12, 2027"),
      ),
    ).toEqual([expect.objectContaining({ doubt: "unsure" })]);
  });

  it("ask for the day where its year is ours, the digits after it read as its hour", () => {
    expect(next("Jan 5 2000: Cardiology")[0]).toMatchObject({ when: "2027-01-05T20:00", asked: ["when"] });
  });

  it("take no hour from a year with a colon after it", () => {
    expect(next("Tuesday, January 5, 2027: Cardiology")).toEqual([
      { part: "visit", name: "Cardiology", when: "2027-01-05" },
    ]);
    expect(next("January 5, 2027: Cardiology at 10:30 AM")[0]).toMatchObject({ when: "2027-01-05T10:30" });
  });

  it("are two on one day, and two whose days come first", () => {
    expect(
      next("Dr. Ada Sample on 01/05/2027 at 10:30 AM and Dr. Ola Fenn on 01/05/2027 at 2 PM"),
    ).toMatchObject([ada, { ...ola, when: "2027-01-05T14:00" }]);
    expect(
      next("01/05/2027 at 10:30 AM with Dr. Ada Sample, 01/12/2027 at 2:00 PM with Dr. Ola Fenn"),
    ).toMatchObject([ada, ola]);
  });
});

describe("what a paper leaves unticked", () => {
  const ADA = "Dr. Ada Sample on 01/05/2027 at 10:30 AM";
  const OLA = "Dr. Ola Fenn on 01/06/2027 at 2:00 PM";

  it("is no visit and nothing to book where it ticks others", () => {
    const ada: unknown = expect.objectContaining({ who: "Dr. Ada Sample", when: "2027-01-05T10:30" });
    expect(next(`☑ ${ADA}`, `☐ ${OLA}`)).toEqual([ada]);
    expect(next(`☐ ${OLA}`, `☑ ${ADA}`)).toEqual([ada]);
    expect(next(`[x] ${ADA} [ ] ${OLA}`)).toEqual([ada]);
    expect(next("☐ Lab work in 2 weeks", "☑ Eye exam in 3 months")).toEqual([
      { part: "todo", name: "Eye exam in 3 months" },
    ]);
  });

  it("takes what stands under it along", () => {
    expect(next(`☑ ${ADA}`, "☐ Dr. Ola Fenn", "01/06/2027 at 2:00 PM")).toHaveLength(1);
    expect(next("☐ Dr. Ola Fenn", `☑ ${ADA}`)[0]).toMatchObject({ who: "Dr. Ada Sample" });
    // With words of its own it may be the unticked one's or another's: it waits for a look.
    expect(next("☑ Eye exam in 3 months", "☐ Dr. Ola Fenn", "Cardiology on 01/06/2027 at 2:00 PM")).toEqual([
      { part: "todo", name: "Eye exam in 3 months" },
      expect.objectContaining({ part: "visit", when: "2027-01-06T14:00", doubt: "unsure" }),
    ]);
    expect(next(`☑ ${ADA}`, "☐ Dr. Ola Fenn", "14 Sample Street", "01/06/2027 at 2:00 PM")[1]).toMatchObject({
      when: "2027-01-06T14:00",
      doubt: "unsure",
    });
    // So does something to book there, but not the next one, which has nothing over it.
    expect(
      next("☑ Eye exam in 3 months", "☐ Dr. Ola Fenn", "Lab work in 2 weeks", "Repeat the scan in 6 months"),
    ).toEqual([
      { part: "todo", name: "Eye exam in 3 months" },
      { part: "todo", name: "Lab work in 2 weeks", doubt: "unsure" },
      { part: "todo", name: "Repeat the scan in 6 months" },
    ]);
    // A name with no box over a ticked day is that visit's, as with no box at all.
    expect(next("Dr. Ada Sample", "☑ 01/05/2027 at 10:30 AM")).toEqual([
      expect.objectContaining({ name: "Dr. Ada Sample", who: "Dr. Ada Sample", when: "2027-01-05T10:30" }),
    ]);
    expect(next("☑ See Cardiology in 2 weeks.", "☑ Call 555-0100 to schedule.")).toEqual([
      { part: "todo", name: "See Cardiology in 2 weeks. Call 555-0100 to schedule." },
    ]);
    // Ticked itself, it is its own.
    expect(next("☐ See Cardiology in 2 weeks", "☑ Call Dr. Ada Sample to schedule")).toEqual([
      { part: "todo", name: "Call Dr. Ada Sample to schedule" },
    ]);
  });

  it("never changes whose a ticked visit is, in any order and however each is laid out", () => {
    const visits = [
      ["Dr. Ada Sample", "01/05/2027 at 10:30 AM"],
      ["Dr. Ola Fenn", "01/06/2027 at 2:00 PM"],
      ["Dr. Bo Carr", "01/07/2027 at 9:00 AM"],
    ] as const;
    const layouts = [
      (who: string, day: string, box: string) => [`${box} ${who} on ${day}`],
      (who: string, day: string, box: string) => [who, `${box} ${day}`],
      (who: string, day: string, box: string) => [`${box} ${who}`, day],
      (who: string, day: string, box: string) => [`${box} ${who} on ${day}`, "14 Sample Street"],
    ];
    for (const layout of layouts)
      // Every way to tick one or two of the three.
      for (const ticks of [1, 2, 3, 4, 5, 6]) {
        const isTicked = (i: number) => !!(ticks & (1 << i));
        const lines = visits.flatMap(([who, day], i) => layout(who, day, isTicked(i) ? "☑" : "☐"));
        const sure = next(...lines).flatMap((one) => ("doubt" in one ? [] : [one.who]));
        expect(sure, lines.join(" | ")).toEqual(visits.flatMap(([who], i) => (isTicked(i) ? [who] : [])));
      }
  });

  it("waits for a look where it ticks nothing: the boxes may be its bullets", () => {
    expect(next(`☐ ${ADA}`, "☐ Lab work in 2 weeks").map(({ doubt }) => doubt)).toEqual(["unsure", "unsure"]);
  });
});

describe("what a paper says to book", () => {
  it("is a to-do in the paper's own words, with no day made up", () => {
    expect(next("See Cardiology in 1 to 2 weeks. Call (555) 010-0142 to schedule.")).toEqual([
      { part: "todo", name: "See Cardiology in 1 to 2 weeks. Call (555) 010-0142 to schedule." },
    ]);
    expect(fixture("ResumenVisita")).toEqual([
      { part: "todo", name: "Regrese en 3 meses para revisar el colesterol." },
    ]);
  });

  it("with a last day to do it by is no visit on that day", () => {
    expect(next("Lab work in 2 weeks, no later than 01/04/2027")).toEqual([
      { part: "todo", name: "Lab work in 2 weeks, no later than 01/04/2027" },
    ]);
  });

  it("with a day to call and book on is no visit on that day", () => {
    const call = "Call Dr. Ada Sample on 01/05/2027 to schedule an appointment";
    expect(next(call)).toEqual([{ part: "todo", name: call }]);
  });

  it("is no call to change a visit, whose day stands", () => {
    expect(next("Call 555-0100 to make changes to your appointment on 01/05/2027")).toEqual([
      expect.objectContaining({ part: "visit", when: "2027-01-05" }),
    ]);
    for (const what of ["make an appointment", "make appointments", "set up follow-up"]) {
      const call = `Call the clinic on 01/05/2027 to ${what}`;
      expect(next(call)).toEqual([{ part: "todo", name: call }]);
    }
  });

  it("is never what to do if something goes wrong, or with a medicine", () => {
    expect(
      next(
        "Call 911 if you have chest pain.",
        "Return to the emergency department if the fever lasts 2 days.",
        "Take ibuprofen for 3 days.",
        "Call us as needed.",
      ),
    ).toEqual([]);
  });

  it("puts a sentence that wraps together again", () => {
    expect(next("Repeat the blood test for potassium at", "any lab in 2 weeks.")).toEqual([
      { part: "todo", name: "Repeat the blood test for potassium at any lab in 2 weeks." },
    ]);
  });
});

it("reads nothing of a paper that is about nobody's care", () => {
  expect(fixture("VisitorGuide")).toEqual([]);
});
