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
      { ...ada, when: "2027-01-05T10:15", doubt: "unsure", asked: ["when"] },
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
  const eyes = { part: "visit", name: "Eye exam", soon: "in 3 months", doubt: "unsure" };
  const ADA = "Dr. Ada Sample on 01/05/2027 at 10:30 AM";
  const OLA = "Dr. Ola Fenn on 01/06/2027 at 2:00 PM";

  it("is no visit and nothing to book where it ticks others", () => {
    const ada: unknown = expect.objectContaining({ who: "Dr. Ada Sample", when: "2027-01-05T10:30" });
    expect(next(`☑ ${ADA}`, `☐ ${OLA}`)).toEqual([ada]);
    expect(next(`☐ ${OLA}`, `☑ ${ADA}`)).toEqual([ada]);
    expect(next(`[x] ${ADA} [ ] ${OLA}`)).toEqual([ada]);
    expect(next("☐ Lab work in 2 weeks", "☑ Eye exam in 3 months")).toEqual([eyes]);
  });

  it("takes what stands under it along", () => {
    expect(next(`☑ ${ADA}`, "☐ Dr. Ola Fenn", "01/06/2027 at 2:00 PM")).toHaveLength(1);
    expect(next("☐ Dr. Ola Fenn", `☑ ${ADA}`)[0]).toMatchObject({ who: "Dr. Ada Sample" });
    // With words of its own it may be the unticked one's or another's: it waits for a look.
    expect(next("☑ Eye exam in 3 months", "☐ Dr. Ola Fenn", "Cardiology on 01/06/2027 at 2:00 PM")).toEqual([
      eyes,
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
      eyes,
      { part: "visit", name: "Lab work", soon: "in 2 weeks", doubt: "unsure" },
      { part: "visit", name: "Scan", soon: "in 6 months", doubt: "unsure" },
    ]);
    // A name with no box over a ticked day is that visit's, as with no box at all.
    expect(next("Dr. Ada Sample", "☑ 01/05/2027 at 10:30 AM")).toEqual([
      expect.objectContaining({ name: "Dr. Ada Sample", who: "Dr. Ada Sample", when: "2027-01-05T10:30" }),
    ]);
    expect(next("☑ See Cardiology in 2 weeks.", "☑ Call 555-0100 to schedule.")).toEqual([
      { part: "visit", name: "Cardiology", soon: "in 2 weeks", doubt: "unsure" },
    ]);
    // Ticked itself, it is its own.
    expect(next("☐ See Cardiology in 2 weeks", "☑ Call Dr. Ada Sample to schedule")).toEqual([
      { part: "visit", name: "Dr. Ada Sample", who: "Dr. Ada Sample", doubt: "unsure" },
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

describe("a visit with no day", () => {
  const visit = (name: string | undefined, soon?: string, who?: string) => ({
    part: "visit",
    ...(name && { name }),
    ...(soon && { soon }),
    ...(who && { who }),
    doubt: "unsure",
  });

  it("is who or what it is with, and when in the paper's words, with no day made up", () => {
    for (const [line, ...says] of [
      ["See Cardiology in 1 to 2 weeks. Call (555) 010-0142 to schedule.", "Cardiology", "in 1 to 2 weeks"],
      ["Return to see Dr. Fenn in 4 weeks to recheck blood pressure.", "Dr. Fenn", "in 4 weeks", "Dr. Fenn"],
      [
        "Physical therapy will call you to start next week.",
        "Physical therapy",
        "will call you to start next week",
      ],
      ["Physical therapy 2 times a week for 6 weeks.", "Physical therapy 2 times a week", "for 6 weeks"],
      ["Call 555-0100 to schedule an eye exam.", "Eye exam"],
      ["Return to clinic in 3 months", undefined, "in 3 months"],
      [
        "Lab: blood count 1 to 2 weeks after the change.",
        "Lab: blood count",
        "1 to 2 weeks after the change",
      ],
      ["Comments: Set the usual follow-up in 6 weeks.", "Usual follow-up", "in 6 weeks"],
    ] as const)
      expect(next(line), line).toEqual([visit(...(says as [string, string?, string?]))]);
    expect(fixture("ResumenVisita")).toEqual([visit("Revisar el colesterol", "en 3 meses")]);
  });

  it("is as soon as the paper says, whatever may bring it sooner, and one for each that is to be booked", () => {
    expect(
      next(
        "See the wound clinic within the next two to three weeks or sooner if the dressing comes off.",
        "See Cardiology in 1 to 2 weeks. Call 555-0100 to schedule your appointment.",
        "Call 555-0100 to schedule an eye exam.",
      ),
    ).toEqual([
      visit("Wound clinic", "within the next two to three weeks"),
      visit("Cardiology", "in 1 to 2 weeks"),
      visit("Eye exam"),
    ]);
    expect(next("Return to the clinic if the wound opens.", "Come back sooner if you have a fever.")).toEqual(
      [],
    );
  });

  it("is no other thing to do, and nothing somebody has or had", () => {
    expect(
      next(
        "Keep the wound dry for 3 days.",
        "No heavy lifting for 6 weeks.",
        "Call your clinic on Monday to choose another medicine.",
        "Reports swelling most evenings for two weeks.",
        "The patient is a 64 year old woman seen in clinic for two years.",
      ),
    ).toEqual([]);
  });

  it("is a table's row whose own cell says when", () => {
    expect(
      read(
        title("After Visit Summary"),
        p("Date of visit: 12/21/2026"),
        h("Appointments and tests"),
        t(
          ["When", "What", "Where"],
          ["01/05/2027 10:30 AM", "Heart visit", "Example Heart Clinic"],
          ["Within 2 weeks", "Dr. Ola Fenn (you call)", "Example Clinic"],
          ["They will call you", "Sleep study", "Example Sleep Center"],
        ),
      ).slice(1),
    ).toEqual([
      { ...visit("Dr. Ola Fenn", "Within 2 weeks", "Dr. Ola Fenn"), where: "Example Clinic" },
      { ...visit("Sleep study", "They will call you"), where: "Example Sleep Center" },
    ]);
  });

  it("with a last day to do it by is no visit on that day", () => {
    expect(next("Lab work in 2 weeks, no later than 01/04/2027")).toEqual([
      visit("Lab work", "in 2 weeks, no later than 01/04/2027"),
    ]);
  });

  it("with a day to call and book on is no visit on that day", () => {
    const call = "Call Dr. Ada Sample on 01/05/2027 to schedule an appointment";
    expect(next(call)).toEqual([visit("Dr. Ada Sample", undefined, "Dr. Ada Sample")]);
  });

  it("is no call to change a visit, whose day stands", () => {
    expect(next("Call 555-0100 to make changes to your appointment on 01/05/2027")).toEqual([
      expect.objectContaining({ part: "visit", when: "2027-01-05" }),
    ]);
    for (const what of ["make an appointment", "make appointments", "set up follow-up"]) {
      const call = `Call the clinic on 01/05/2027 to ${what}`;
      expect(next(call)[0], call).not.toHaveProperty("when");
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
      visit("Blood test for potassium at any lab", "in 2 weeks"),
    ]);
  });
});

it("reads nothing of a paper that is about nobody's care", () => {
  expect(fixture("VisitorGuide")).toEqual([]);
});

describe("what comes next under a heading nobody knows, or none", () => {
  /** A clinic's paper of March 12, 2026, with these lines under `heading`. */
  const under = (heading: string, ...lines: string[]) =>
    read(title("Example Family Clinic"), p("Sent: 03/12/2026"), h(heading), p(...lines));
  const letter = (...lines: string[]) => read(p("March 12, 2026", "Dear Ms. Sample,", ...lines));

  it("is offered for a look, never sure", () => {
    for (const heading of [
      "Your visits",
      "What happens next",
      "WHAT NEXT",
      "Plan / orders",
      "Things for you to do",
      "To be booked:",
      "Qué sigue",
    ])
      expect(
        under(heading, "Dr. Ada Sample, Thursday, April 2, 2026 at 9:20 AM", "Bone scan again in 2 years."),
        heading,
      ).toEqual([
        {
          part: "visit",
          name: "Dr. Ada Sample",
          who: "Dr. Ada Sample",
          when: "2026-04-02T09:20",
          doubt: "unsure",
        },
        { part: "visit", name: "Bone scan", soon: "in 2 years", doubt: "unsure" },
      ]);
  });

  it("is no medicine, advice or day gone by that stands there too", () => {
    expect(
      under(
        "The plan",
        "> Start examplol 70 mg, one tablet once a week.",
        "> Raise your vitamin D from 1,000 units to 2,000 units a day.",
        "The CT on March 5 showed nothing new.",
        "Chest X-ray: March 5",
        "Call the nurse line the same day for",
        "a fever of 101 F.",
        "Most people need a second shot in 6 months.",
      ),
    ).toEqual([]);
  });

  it("is read in a letter's sentences, over the lines they wrap", () => {
    expect(
      letter(
        "He should not drive until he has been tested. We have booked a driving evaluation for Tuesday,",
        "March 24, 2026 at 1:00 PM at Example Rehabilitation. It takes two hours, and he will need his",
        "glasses. We would like to see him again in about 3 months.",
      ),
    ).toEqual([
      expect.objectContaining({ part: "visit", when: "2026-03-24T13:00", doubt: "unsure" }),
      { part: "visit", soon: "in about 3 months", doubt: "unsure" },
    ]);
    // "It is booked for …" is named by the sentence before it.
    expect(
      letter("Vein mapping is an ultrasound. It is booked for March 24, 2026 at 9:30 AM.")[0],
    ).toMatchObject({
      name: "Vein mapping is an ultrasound",
      when: "2026-03-24T09:30",
    });
  });

  it("is a day with its hour told to somebody, whatever it is called, and none in a table or with a dose", () => {
    expect(
      letter("My office has you down to come in on 04/18/2026 at 2:40 p.m. If that is no good, call us."),
    ).toEqual([expect.objectContaining({ when: "2026-04-18T14:40", doubt: "unsure" })]);
    expect(letter("Given: RS, LM 04/18/2026 9:00 AM", "You take 20 mg on 04/18/2026 at 9:00 AM.")).toEqual(
      [],
    );
  });

  it("takes an operation's day for no day of the paper's own", () => {
    expect(read(p("Surgery day: Thursday, April 2, 2026", "Mailed: March 12, 2026"))).toEqual([
      expect.objectContaining({ name: "Surgery day", when: "2026-04-02", doubt: "unsure" }),
    ]);
  });

  it("is none of a letter's other days and spans", () => {
    expect(
      letter(
        "Your blood test on March 5 was normal.",
        "The scan is dated April 9.",
        "Take one tablet twice a day for 7 days.",
        "If the swelling is no better in 2 weeks, we will plan a scan.",
        "Your refill lasts until April 9, 2026.",
        "Most people are seen for a second test in 6 weeks.",
      ),
    ).toEqual([]);
  });

  it("is none where the paper doesn't say what day it is", () => {
    expect(read(p("Your next test is on Thursday, April 2, 2026 at 9:20 AM."))).toEqual([]);
  });

  it("keeps two visits of one day, and drops one only where both say the same", () => {
    const names = (...items: Item[]) => read(...items).map(({ name, when }) => [name, when]);
    const day = "Thursday, April 2, 2026";
    expect(
      names(
        title("Mailed: March 12, 2026"),
        h("Your visits"),
        p(`Cardiology, ${day} at 9:20 AM`, `Eye clinic, ${day} at 2:00 PM`, `Dentist, ${day}`),
      ),
    ).toEqual([
      ["Cardiology", "2026-04-02T09:20"],
      ["Eye clinic", "2026-04-02T14:00"],
      ["Dentist", "2026-04-02"],
    ]);
    expect(
      letter(
        `Your heart scan is on ${day} at 9:20 AM.`,
        `Your eye exam is on ${day} at 3:00 PM.`,
        `Please come early for the heart scan on ${day}.`,
      ).map(({ when }) => when),
    ).toEqual(["2026-04-02T09:20", "2026-04-02T15:00"]);
    expect(
      names(
        title("Mailed: March 12, 2026"),
        h("Follow-up"),
        p(`Cardiology, ${day} at 9:20 AM`),
        h("What happens next"),
        p(`Eye clinic, ${day} at 2:00 PM`, `Cardiology, ${day} at 9:20 AM`),
      ),
    ).toEqual([
      ["Cardiology", "2026-04-02T09:20"],
      ["Eye clinic", "2026-04-02T14:00"],
    ]);
  });

  it("keeps a visit beside another of its day at the same place, or told by one word of it", () => {
    const visits = read(
      title("Mailed: March 12, 2026"),
      h("Follow-up"),
      p("Dr. Ada Sample, Example Clinic, Thursday, April 2, 2026 at 9:20 AM"),
      h("What happens next"),
      p(
        "MRI scan, Example Clinic, Thursday, April 2, 2026",
        "Heart scan, Thursday, April 2, 2026 at 1:00 PM",
        "Heart doctor, Thursday, April 2, 2026",
      ),
    );
    expect(visits).toHaveLength(4);
  });

  it("is a visit after an operation, one moved, one to a last day, and one that says what to do if it is called off", () => {
    const rows = [
      "First visit after surgery, April 9, 2026 at 9:20 AM",
      "Follow-up after discharge, April 9, 2026 at 9:20 AM with Dr. Ada Sample",
      "Chequeo después de cirugía, 9 de abril de 2026 a las 9:20 AM",
      "Surgery check, rescheduled: April 9, 2026 at 9:20 AM",
      "Eye exam, April 9, 2026 at 9:20 AM, which can be cancelled up to a day before",
    ];
    for (const row of rows) {
      const visits = read(title("Mailed: March 12, 2026"), h("What happens next"), p(row));
      expect(visits, row).toEqual([expect.objectContaining({ when: "2026-04-09T09:20", doubt: "unsure" })]);
    }
    expect(
      letter("Your visit after surgery, April 9, 2026 at 9:20 AM, is with Dr. Ada Sample."),
    ).toHaveLength(1);
    expect(letter("You have physical therapy from April 9, 2026 through May 9, 2026.")).toHaveLength(1);
  });

  it("gives a letter's day the hour its next line says", () => {
    expect(
      letter(
        "We have booked you for an eye exam on Thursday, April 2, 2026",
        "Dr. Ada Sample will see you at 9:20 AM.",
      ),
    ).toEqual([expect.objectContaining({ when: "2026-04-02T09:20", who: "Dr. Ada Sample" })]);
  });

  it("takes long lines of a list for a visit each, not for one that wraps", () => {
    const visits = read(
      title("Mailed: March 12, 2026"),
      h("Your visits"),
      p(
        "Dr. Ada Sample, family doctor, Thursday, April 2, 2026 at 10:30 AM",
        "Dr. Ola Fenn, surgery, Friday, April 3, 2026 at 2:15 PM, Example Clinic",
        "Chest X-ray, Monday, April 6, 2026 at 8:00 AM",
      ),
    );
    expect(visits.map(({ who, when }) => [who, when])).toEqual([
      ["Dr. Ada Sample", "2026-04-02T10:30"],
      ["Dr. Ola Fenn", "2026-04-03T14:15"],
      [undefined, "2026-04-06T08:00"],
    ]);
  });

  it("is no visit called off, no result's day and no deadline, but is one put on another day", () => {
    expect(
      letter(
        "Your appointment on April 2, 2026 at 9:20 AM is cancelled.",
        "Your insurance will not cover the visit after April 9, 2026.",
        "Test results due April 9, 2026.",
        "Su cita del 2 de abril de 2026 a las 9:20 AM fue cancelada.",
      ),
    ).toEqual([]);
    expect(letter("Your appointment is rescheduled to April 9, 2026 at 9:20 AM.")).toEqual([
      expect.objectContaining({ when: "2026-04-09T09:20", doubt: "unsure" }),
    ]);
  });

  it("is not said twice where a part that is known says it", () => {
    const visits = read(
      title("After Visit Summary"),
      p("Date of visit: 12/21/2026", "Your next visit is on 01/05/2027 at 10:30 AM."),
      h("Follow-up"),
      p("Dr. Ada Sample 01/05/2027 10:30 AM"),
    );
    expect(visits).toEqual([
      { part: "visit", name: "Dr. Ada Sample", who: "Dr. Ada Sample", when: "2027-01-05T10:30" },
    ]);
  });
});

describe("a visit whose own words are only a label", () => {
  it("is named by what stands over it, with the time to be there", () => {
    expect(
      read(
        title("Orders"),
        p("Order date: 03/03/2031", "Scheduled: see below"),
        h("Ultrasound of the thyroid"),
        t(["Scheduled", "Friday 03/14/2031, check in 8:45 AM, exam 9:00 AM"]),
      ),
    ).toMatchObject([{ name: "Ultrasound of the thyroid", when: "2031-03-14T08:45", doubt: "unsure" }]);
    expect(
      read(
        title("Orders"),
        p("Order date: 03/03/2031"),
        h("Imaging"),
        p("MRI of the left knee", "Appointment: Tuesday, March 18, 2031 at 2:30 PM; arrive 2:00 PM"),
      ),
    ).toMatchObject([{ name: "MRI of the left knee (arrive 2:00 PM)", when: "2031-03-18T14:30" }]);
    expect(
      read(
        title("Getting Ready for Your Colonoscopy"),
        p("Instructions given: March 3, 2031", "PROCEDURE DATE: Friday, March 14, 2031. ARRIVE AT 9:00 AM"),
        p("Friday, March 14, 2031, 5:00 AM drink the second half."),
      ),
    ).toMatchObject([{ name: "Colonoscopy", when: "2031-03-14T09:00", doubt: "unsure" }]);
  });
});

describe("a paper's own stamps and days gone by", () => {
  it("are no visits, and open none", () => {
    expect(
      read(
        title("After Visit Summary"),
        p("Date of visit: 02/25/2031"),
        h("History (Lena Okafor MD; 3/7/2031 6:10 AM)"),
        p("Cast check done 12/4/2030.", "Vitals (Sam Reyes; 3/7/2031 2:05 PM)"),
        h("Follow-up"),
        p(
          "Seen 12/4/2030 for knee pain",
          "Dr. Ola Fenn 12/4/2030 9:00 AM",
          "Performed: 3/6/2031",
          "Activation code: AB12 (expires 04/01/2031)",
          "Signed electronically by Okafor, Lena (3/7/2031 3:12 PM)",
          "Dr. Ada Sample 03/14/2031 9:45 AM",
        ),
      ),
    ).toEqual([{ part: "visit", name: "Dr. Ada Sample", who: "Dr. Ada Sample", when: "2031-03-14T09:45" }]);
  });
});

describe("a visit under its own heading is never lost, and no day is made up", () => {
  const under = (...lines: string[]) =>
    read(
      title("After Visit Summary"),
      p("Date of visit: 12/21/2026"),
      h("Follow-up appointments"),
      p(...lines),
    );

  it.each([
    ["01/05/2027, 10:30 AM Dr. Ada Sample - Example Heart Clinic", "2027-01-05T10:30"],
    ["01/05/2027, 10:30 AM Cardiology follow-up - Dr. Ada Sample", "2027-01-05T10:30"],
    ["01/05/2027, 10:30 AM Cardiology - Example Heart Clinic", "2027-01-05T10:30"],
  ])("%s is a visit, and no page's head", (line, when) => {
    const visits = under(line);
    expect(visits).toMatchObject([{ when }]);
    expect(visits[0]).not.toHaveProperty("doubt");
  });

  it.each([
    "Nurse visit - Home",
    "Lab results review - Example Clinic",
    "Medical records visit - Example Clinic",
  ])("%s may be a page's head: it asks", (words) =>
    expect(under(`01/05/2027, 10:30 AM ${words}`)).toMatchObject([{ doubt: "unsure" }]),
  );
  it("takes no clinic's name for a page's", () => {
    const visits = under("01/05/2027, 10:30 AM Cardiology - Charter Oak Clinic");
    expect(visits).toMatchObject([{ when: "2027-01-05T10:30" }]);
    expect(visits[0]).not.toHaveProperty("doubt");
  });

  it("asks about a page's head that doesn't say what it is", () => {
    expect(under("01/05/2027, 10:30 AM Evergreen - Overview")).toMatchObject([{ doubt: "unsure" }]);
    expect(under("01/05/2027, 10:30 AM Evergreen Portal - Overview")).toEqual([]);
  });

  it.each([
    "Primary care in 1 week",
    "Orthopedics in 2 weeks",
    "Surgeon in 10 days",
    "OB/GYN in 6 weeks",
    "Psychiatry in 1 month",
    "Wound care in 1 week",
    "Pediatrics in 2 weeks",
    "Call your dentist in 2 weeks",
    "Call your surgeon in 2 weeks",
    "Pain management in 4 weeks",
    "Complete blood count in 2 weeks",
    "Exercise stress test in 2 weeks",
    "Dressing change in 3 days",
    "Cardiology in 2 wks",
    "Primary care in October",
    "Podiatry in ten days",
  ])("%s is one with no day", (line) => {
    const visits = under(line);
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({ part: "visit", soon: line.slice(line.lastIndexOf(" in ") + 1) });
    expect(visits[0]).not.toHaveProperty("when");
  });

  it.each([
    "Walk a little more in 2 days",
    "You may drive in 2 weeks",
    "Return to work in 1 week",
    "Swelling should go away in 3 days",
    "Results will be ready in 3 days",
    "Call us in 2 days with your readings",
    "Pain for 2 weeks",
    "Patient has had chest pain for 2 weeks",
    "Patient reports dizziness within 2 weeks",
    "Patient may return to work in 1 week",
    "Patient may shower in 2 days",
    "Patient to call the office in 2 days with readings",
    "Patient to take prednisone for 2 weeks",
    "Patient will feel better in 2 weeks",
    "Ibuprofen 400 mg every 6 hours",
    "Stay home 3 days",
    "No lifting for 6 weeks",
    "Complete the form in 2 days",
    "Stent placed 2 years ago",
    "Cancel at least 24 hours before",
    "Please arrive 10-15 minutes early",
  ])("%s is none", (line) => expect(under(line)).toEqual([]));

  it.each([
    ["See Cardiology in 1-2 weeks", "Cardiology", "in 1-2 weeks"],
    ["Follow up with Dr. Ada Sample in 3-4 weeks.", "Dr. Ada Sample", "in 3-4 weeks"],
    ["Cardiology in 7–10 days", "Cardiology", "in 7–10 days"],
    ["See Cardiology in 6-8 wks", "Cardiology", "in 6-8 wks"],
    ["Primary care 1 week", "Primary care", "1 week"],
    ["Primary care, 1-2 weeks", "Primary care", "1-2 weeks"],
    ["Orthopedics: 2 weeks", "Orthopedics", "2 weeks"],
    ["Surgeon - 2 weeks", "Surgeon", "2 weeks"],
    ["Primary care next week", "Primary care", "next week"],
    ["Primary care within 7 days of discharge", "Primary care", "within 7 days of discharge"],
    ["Wound clinic (2 weeks)", "Wound clinic", "2 weeks"],
    ["Plan to see Cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Patient to follow up with PCP in 1-2 weeks", "PCP", "in 1-2 weeks"],
    ["Patient should follow up with Dr. Ada Sample in 2 weeks", "Dr. Ada Sample", "in 2 weeks"],
    ["Patient needs a follow-up appointment in 2 weeks", "Follow-up appointment", "in 2 weeks"],
    ["The patient will see cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Pt to follow up with cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Pt. follow up with cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Patient follow-up with cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Mom needs to see cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Patient and family to follow up with PCP in 2 weeks", "PCP", "in 2 weeks"],
    ["Mr. Sample should see his PCP in 2 weeks", "PCP", "in 2 weeks"],
    ["Patient was advised to see primary care in 2 weeks", "Primary care", "in 2 weeks"],
    ["Patient is scheduled with cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Patient has an appointment with Cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["She has an appointment with Cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["She is to follow up with Cardiology in 2 weeks", "Cardiology", "in 2 weeks"],
    ["Patient due for colonoscopy in 3 months", "Colonoscopy", "in 3 months"],
    ["La paciente debe ver a cardiología en 2 semanas", "Cardiología", "en 2 semanas"],
    ["Bring your child back in 2 weeks", "Bring your child back", "in 2 weeks"],
    ["Allow 2 weeks before seeing Dr. Ada Sample", "Dr. Ada Sample", "2 weeks before seeing Dr. Ada Sample"],
    ["Remove stitches in 10 days", "Remove stitches", "in 10 days"],
  ])("%s has no day", (line, name, soon) => {
    const visits = under(line);
    expect(visits).toMatchObject([{ name, soon }]);
    expect(visits[0]).not.toHaveProperty("when");
  });

  it.each([
    "Call our office to schedule a visit in 2 weeks",
    "Call the office in 2 weeks for an appointment",
  ])("%s takes no office for its name", (line) => {
    const visits = under(line);
    expect(visits).toHaveLength(1);
    expect(visits[0]?.name ?? "").not.toMatch(/office/i);
  });

  it("is none on the paper's own day", () => {
    expect(under("Dr. Ada Sample 12/21/2026 9:00 AM")).toEqual([]);
  });
});

describe("a visit's day, its place and what it is for, each from its own line", () => {
  const chart = (...lines: string[]) => read(title("Example Clinic"), h("Appointments"), p(...lines));

  it("takes no name from a line that prints another day, over it or under it", () => {
    const check = "Check after the stent change. Eats well.";
    for (const lines of [
      ["Seen 11/3/2030 ahead of the drainage", "3/9/2031", check],
      ["3/9/2031", check],
    ])
      expect(chart(...lines), lines[0]).toEqual([
        expect.objectContaining({ when: "2031-03-09", name: "Check after the stent change" }),
      ]);
    expect(chart("3/9/2031", "Seen 11/3/2030 for knee pain")[0]).not.toHaveProperty("name");
    // Under a heading that may hold other things too, a day gone by is nobody's visit to come.
    expect(under("Plan", "Seen 2/3/2026 for a cast check", "Thursday, April 2, 2026")).toEqual([
      { part: "visit", when: "2026-04-02", doubt: "unsure" },
    ]);
  });

  const under = (heading: string, ...lines: string[]) =>
    read(title("Example Family Clinic"), p("Sent: 03/12/2026"), h(heading), p(...lines));

  it("is still asked for by a sentence that says who saw them, or whom they met", () => {
    for (const line of [
      "See the cardiologist you met in the hospital in 2 weeks",
      "Follow up with Dr. Ada Sample, who saw you in the ED, in 2 weeks",
    ])
      expect(under("Plan", line), line).toHaveLength(1);
    expect(under("Plan", "Saw the cardiologist, back in 2 weeks")).toEqual([]);
  });

  it("is the only visit where the same line, or one under it, tells of an earlier one", () => {
    for (const lines of [
      ["3/9/2031 Seen 11/3/2030 for knee pain"],
      ["3/9/2031", "Seen 11/3/2030 for knee pain"],
      ["3/9/2031", "Patient was seen 11/3/2030 for knee pain"],
    ])
      expect(
        chart(...lines).map(({ when, name }) => ({ when, name })),
        lines.join(" | "),
      ).toEqual([{ when: "2031-03-09", name: undefined }]);
    // Only the words that look back go: the visit's own name stays.
    for (const lines of [
      ["3/9/2031 10:00 AM Cardiology, last seen 11/3/2030"],
      ["3/9/2031 10:00 AM", "Cardiology, last seen 11/3/2030"],
    ])
      expect(
        next(...lines).map(({ when, name }) => ({ when, name })),
        lines.join(" | "),
      ).toEqual([{ when: "2031-03-09T10:00", name: "Cardiology" }]);
    // What is to come keeps its name, whatever day it looks back to.
    expect(chart("3/9/2031 Follow up of surgery done 11/3/2030")).toMatchObject([
      { when: "2031-03-09", name: "Follow up of surgery done" },
    ]);
    expect(next("Patient has an appointment 3/9/2031 with cardiology")).toHaveLength(1);
  });

  it("takes a few words under its place for its name, for a look, where nothing else names it", () => {
    const top = ["3/20/2031 2:15 PM", "Location: Northside Clinic West"];
    expect(next(...top, "Wound care.")).toMatchObject([{ name: "Wound care" }]);
    for (const line of ["Wound care", "Annual wellness", "Hearing aid", "Wound care / dressing"])
      expect(next(...top, line), line).toMatchObject([{ name: line, doubt: "unsure" }]);
    expect(next(...top, "Wound care", "Lena Okafor, MD")).toMatchObject([
      { name: "Wound care", who: "Lena Okafor, MD" },
    ]);
    const [named] = next(...top, "Wound care", "Reason for visit: Cast check");
    expect(named).toMatchObject({ name: "Cast check" });
    expect(named).not.toHaveProperty("doubt");
    for (const line of ["Lives with daughter", "Mother", "Second floor", "Bring your insurance card"])
      expect(next(...top, line)[0], line).not.toHaveProperty("name");
  });

  it("is no name for its place, wherever the line that says it stands", () => {
    const where = "Northside Clinic West";
    for (const lines of [
      [
        "3/20/2031 2:15 PM",
        `Location: ${where}`,
        "Provider: Lena Okafor, MD",
        "Reason for visit: Cast check",
      ],
      ["Cast check", `Location: ${where}`, "3/20/2031 2:15 PM"],
      [`Location: ${where}`, "3/20/2031 2:15 PM", "Cast check"],
      [`Cast check 3/20/2031 2:15 PM Location: ${where}`],
    ])
      expect(chart(...lines), lines.join(" | ")).toMatchObject([
        { name: "Cast check", when: "2031-03-20T14:15", where },
      ]);
    expect(chart("3/20/2031 2:15 PM", `Location: ${where}`, "Lena Okafor, MD")).toMatchObject([
      { name: "Lena Okafor, MD", who: "Lena Okafor, MD", where },
    ]);
  });

  it("is left with no name where only its place and who somebody is stand under it", () => {
    const [visit] = chart(
      "3/20/2031 2:15 PM",
      "Location: Northside Clinic West",
      "DOB: 2/3/1949",
      "Widowed / Language: English",
    );
    expect(visit).toMatchObject({ where: "Northside Clinic West" });
    expect(visit).not.toHaveProperty("name");
  });
});

describe("a visit's hour and place at the top and what it was for over its text", () => {
  const top = ["3/9/2031 2:15 PM", "Location: Northside Clinic West"];
  const visits = (...lines: string[]) =>
    read(title("Example Clinic"), h("Appointments"), p(...lines)).map(({ when, name, where }) => ({
      when,
      name,
      where,
    }));

  it("is one row with both, and only where one name may be its own", () => {
    const named = { when: "2031-03-09T14:15", name: "Cast check", where: "Northside Clinic West" };
    expect(visits(...top, "3/9/2031", "Cast check")).toEqual([named]);
    expect(visits(...top, "3/9/2031", "Cast check", "3/9/2031", "Hearing test")).toHaveLength(3);
    // The hour stays, whichever of the two says it, in either order.
    const heart = expect.objectContaining({ when: "2031-03-20T09:00", name: "Cardiology" }) as unknown;
    expect(visits("3/20/2031", "3/20/2031 9:00 AM Cardiology")).toEqual([heart]);
    expect(visits("3/20/2031 9:00 AM Cardiology", "3/20/2031")).toEqual([heart]);
    // An hour its own row doubts is doubted in the one row too.
    for (const line of ["Arrive by 8:45 AM", "Office hours until 5:00 PM"])
      expect(next("3/20/2031", "3/20/2031 Cardiology", line), line).toMatchObject([
        { name: "Cardiology", doubt: "unsure", asked: ["when"] },
      ]);
    // Another day's is another visit, and so is one at another hour.
    expect(visits(...top, "3/19/2031", "Cast check")).toHaveLength(2);
    expect(visits(...top, "3/9/2031 4:00 PM", "Cast check")).toHaveLength(2);
  });
});

describe("an order for a visit in a chart's words", () => {
  it.each([
    ["Patient had surgery, follow up in 2 weeks", "Follow up"],
    ["Patient was seen in the ED and should follow up with PCP in 2 weeks", "PCP"],
    ["Patient states she will see PCP in 2 weeks", "PCP"],
    ["Cardiology to see patient in 2 weeks", "Cardiology"],
    ["Recommend follow up with GI in 2 weeks", "GI"],
    ["Patient to be contacted by cardiology in 2 weeks", "Cardiology"],
    ["Contact cardiology in 2 weeks", "Cardiology"],
    ["Patient advised follow up with PCP in 2 weeks", "PCP"],
    ["Patient discharged home with cardiology follow up in 2 weeks", "Cardiology follow up"],
    ["Start physical therapy in 2 weeks", "Physical therapy"],
    ["Patient to start PT in 2 weeks", "PT"],
    ["Resume cardiac rehab in 2 weeks", "Cardiac rehab"],
    ["Patient to continue with cardiology in 2 weeks", "Cardiology"],
    ["Patient to stop by clinic in 2 weeks", "Stop by clinic"],
  ])("%s is %s", (line, name) => expect(next(line)).toMatchObject([{ name, soon: "in 2 weeks" }]));

  it("is read under any heading, and a story is not", () => {
    const told = (line: string) =>
      read(title("Discharge Instructions"), p("Date of visit: 12/21/2026"), h("Plan"), p(line));
    expect(told("Patient to see cardiology in 3 weeks")).toMatchObject([{ name: "Cardiology" }]);
    for (const line of [
      "She saw the nurse in June",
      "Patient had a stroke and was seen by neurology 2 weeks ago",
      "Patient had surgery, and pain in 2 days",
    ])
      expect(told(line), line).toEqual([]);
  });
});

describe("what is no visit, and what is one", () => {
  const told = (...lines: string[]) =>
    read(title("After Visit Summary"), p("Date of visit: 12/21/2026"), h("What happens next"), p(...lines));

  it("is a treatment every so many hours, and no medicine or dressing", () => {
    expect(next("Dialysis every 48 hours")).toMatchObject([{ name: "Dialysis", soon: "every 48 hours" }]);
    for (const line of [
      "Ibuprofen every 6 hours",
      "Change dressing every 12 hours",
      "Start metformin in 2 weeks",
      "Continue antibiotic therapy in 2 weeks",
      "Stop aspirin in 2 weeks",
    ])
      expect(next(line), line).toEqual([]);
  });

  it("is none once called off, and one that only can be", () => {
    expect(told("Your appointment on January 9, 2027 at 9:20 AM will be cancelled.")).toEqual([]);
    expect(told("Your appointment on January 9, 2027 at 9:20 AM can be cancelled online.")).toHaveLength(1);
    expect(
      told("Your appointment on January 9, 2027 at 9:20 AM will be cancelled unless you confirm."),
    ).toHaveLength(1);
  });

  it("is one that only speaks of cover, of results, or of a way to go through", () => {
    for (const line of [
      "Wellness visit January 9, 2027 at 9:20 AM, Medicare covers it",
      "Medicare covers your visit on January 9, 2027 at 9:20 AM",
      "Your results will be discussed after your visit January 9, 2027 at 9 AM",
      "Follow up visit through telehealth January 9, 2027 at 9 AM",
      "Office visit Monday through Friday January 9, 2027",
    ])
      expect(told(line), line).toHaveLength(1);
  });

  it("is none under a follow-up heading either, called off or only paid till", () => {
    for (const line of [
      "Your appointment on January 9, 2027 at 9:20 AM replaces the one cancelled last week.",
      "Appointment January 9, 2027 at 9:20 AM to replace your cancelled visit.",
      "Your visit on January 9, 2027 at 9:20 AM will replace the cancelled one.",
      "Visit January 9, 2027 at 9:20 AM to replace your eye visit that was cancelled.",
      "Appointment January 9, 2027 at 9:20 AM to replace your visit because it was cancelled.",
      "Appointment January 9, 2027 at 9:20 AM to replace the visit you have cancelled.",
      "Appointment January 9, 2027 at 9:20 AM to replace the visit that had to be cancelled.",
      "Appointment January 9, 2027 at 9:20 AM to replace your visit that was on January 2 and was cancelled.",
      "This is a replacement for your cancelled visit: January 9, 2027 at 9:20 AM with Dr. Fenn.",
    ])
      expect(next(line), line).toHaveLength(1);
    for (const line of [
      "Your appointment on January 9, 2027 at 9:20 AM will be cancelled.",
      "Your insurance covers visits through January 9, 2027.",
      "Therapy visits through January 9, 2027",
      "Your knee replacement on January 9, 2027 at 9:20 AM has been cancelled.",
      "Your visit on January 9, 2027 at 9:20 AM to replace your check-up is cancelled.",
      "Your visit on January 9, 2027 at 9:20 AM to replace your check-up got cancelled.",
      "Your visit on January 9, 2027 at 9:20 AM to replace your check-up had to be cancelled.",
      "Your visit on January 9, 2027 at 9:20 AM to replace your check-up that you missed is cancelled.",
      "Your surgery to replace your knee on January 9, 2027 at 9:20 AM has been cancelled.",
    ])
      expect(next(line), line).toEqual([]);
  });

  it("is none on a day something only lasts till, is paid till, or has results after", () => {
    for (const line of [
      "Your insurance covers visits through January 9, 2027.",
      "Therapy visits through January 9, 2027",
      "Results of your test after January 9, 2027",
    ])
      expect(told(line), line).toEqual([]);
    expect(told("Terapia desde el 9 de enero hasta el 9 de febrero de 2027")).toMatchObject([
      { when: "2027-01-09" },
    ]);
    expect(told("Therapy sessions January 9 through February 9, 2027")).toMatchObject([
      { when: "2027-01-09" },
    ]);
  });

  it("is none on the day somebody was seen, told over the visit to come", () => {
    expect(next("Patient was seen 11/3/2030 for knee pain", "3/9/2031 Cast check")).toMatchObject([
      { name: "Cast check", when: "2031-03-09" },
    ]);
    expect(
      next("Patient was seen 11/3/2030 for knee pain.", "Next appointment: 3/9/2031 Cast check"),
    ).toMatchObject([{ name: "Cast check", when: "2031-03-09" }]);
    expect(next("Patient has an appointment 11/3/2030", "3/9/2031 Cast check")).toHaveLength(2);
  });

  it("is named by what it is, not by the part of its place over that", () => {
    const at = ["3/9/2031 9:20 AM", "Location: Fictional Clinic"];
    expect(next(...at, "Main Campus", "Wound care")).toMatchObject([{ name: "Wound care" }]);
    expect(next(...at, "Wound care", "Main Campus")).toMatchObject([{ name: "Wound care" }]);
    // A town, or a line of the address, wherever it stands.
    for (const lines of [
      ["Springfield", "Wound care"],
      ["Wound care", "Springfield"],
      ["Unit 4", "Wound care"],
      ["Springfield", "Unit 4", "Wound care"],
      ["123 Main Street", "Springfield, IL 62701", "Wound care"],
    ])
      expect(next(...at, ...lines), lines.join(" | ")).toMatchObject([
        { name: "Wound care", doubt: "unsure" },
      ]);
    expect(next(...at, "Podiatry", "Fall risk")).toMatchObject([{ name: "Podiatry" }]);
    expect(next(...at, "Imaging", "Breast care")).toMatchObject([{ name: "Imaging" }]);
  });

  it("is a second one of the day where only its place names it, and that is another's", () => {
    const first = "Cardiology, January 9, 2027 at 9:20 AM";
    expect(next(first, "Appointment at the Eye Clinic, January 9, 2027")).toHaveLength(2);
    expect(next(first, "Appointment, January 9, 2027")).toHaveLength(next(first).length + 1);
    expect(told(first, "Appointment at the Eye Clinic, January 9, 2027").map(({ name }) => name)).toEqual([
      "Cardiology",
      "Appointment at the Eye Clinic",
    ]);
    expect(told(first, "Appointment at the Cardiology Clinic, January 9, 2027")).toHaveLength(1);
  });
});
