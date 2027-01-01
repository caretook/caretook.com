import { describe, expect, it } from "vitest";
import { clockTimes, paperMoment, paperMoments, paperStay } from "./paperMoment";
import { paperParts } from "./paperParts";

const STAY = { from: "2026-12-30", to: "2027-01-02" };

describe("a moment as a paper prints it", () => {
  it.each([
    ["12/18/2026 9:00 PM", { day: "2026-12-18", time: "21:00" }],
    ["12/18/26 9:00 pm", { day: "2026-12-18", time: "21:00" }],
    ["Dec 19, 2026 6:40 AM", { day: "2026-12-19", time: "06:40" }],
    ["December 19, 2026 at 6:40 a.m.", { day: "2026-12-19", time: "06:40" }],
    ["2026-12-19 06:40", { day: "2026-12-19", time: "06:40" }],
    ["21:00", { time: "21:00" }],
    ["0645", { time: "06:45" }],
    ["9 PM", { time: "21:00" }],
    ["12:00 AM", { time: "00:00" }],
    ["12:00 PM", { time: "12:00" }],
    ["12:30 AM", { time: "00:30" }],
    ["noon", { time: "12:00" }],
    ["midnight", { time: "00:00" }],
    ["12/18/2026", { day: "2026-12-18" }],
    ["14 de septiembre de 2026 a las 18:00", { day: "2026-09-14", time: "18:00" }],
    ["14/09/2026 18:00", { day: "2026-09-14", time: "18:00" }],
    ["22 sep 2026, 9:00 p. m.", { day: "2026-09-22", time: "21:00" }],
    ["once", {}],
    ["02/30/2026", {}],
  ])("reads %s", (words, moment) => {
    expect(paperMoment(words)).toEqual(moment);
  });

  it("gives a date with no year the year it falls in inside the stay, over New Year too", () => {
    expect(paperMoment("12/31 0900", { stay: STAY })).toEqual({ day: "2026-12-31", time: "09:00" });
    expect(paperMoment("01/01 0900", { stay: STAY })).toEqual({ day: "2027-01-01", time: "09:00" });
    expect(paperMoment("Jan 2, 8:00 AM", { stay: STAY })).toEqual({ day: "2027-01-02", time: "08:00" });
  });

  it("leaves the day out where no year can be told", () => {
    expect(paperMoment("12/19 0645")).toEqual({ time: "06:45" });
    expect(paperMoment("03/15 0645", { stay: STAY })).toEqual({ time: "06:45" });
  });

  it("doubts a date that reads two ways on a paper that may write the day first", () => {
    expect(paperMoment("03/11/2026", { foreign: true })).toEqual({ day: "2026-11-03", doubt: true });
    expect(paperMoment("03/11/2026")).toEqual({ day: "2026-03-11" });
    expect(paperMoment("03/03/2026", { foreign: true })).toEqual({ day: "2026-03-03" });
  });

  it("takes the reading that falls in the stay where only one does", () => {
    const stay = { from: "2026-11-02", to: "2026-11-05" };
    expect(paperMoment("03/11/2026 08:00", { foreign: true, stay })).toEqual({
      day: "2026-11-03",
      time: "08:00",
    });
  });

  it.each([
    ["Dec 18 1000 mg", { day: "2026-12-18" }],
    ["Dec 18, 1000 mg", { day: "2026-12-18" }],
    ["12/18/2026 1000 mg", { day: "2026-12-18" }],
    ["12/18/2026 1,000 units", { day: "2026-12-18" }],
    ["Dec 18, 2026", { day: "2026-12-18" }],
    ["Dec 18 2026", { day: "2026-12-18" }],
    // A year that isn't the stay's is a year all the same.
    ["Dec 18 2025", { day: "2025-12-18" }],
    ["ceftriaxone 1000 IV", {}],
    ["Dec 18 1000", { day: "2026-12-18", time: "10:00" }],
    ["12/18/2026 2130", { day: "2026-12-18", time: "21:30" }],
  ])(
    "takes four digits after a day for a time only with no unit and no year in them: %s",
    (words, moment) => {
      expect(paperMoments(words, { stay: { from: "2026-12-16", to: "2026-12-20" } })).toEqual(
        Object.keys(moment).length ? [moment] : [],
      );
    },
  );

  it("takes a year with a colon after it for a time where the stay is of other years", () => {
    const stay = { from: "2026-12-17", to: "2026-12-21" };
    for (const line of ["Dec 18 2000: given", "18 Dec 2000: given"]) {
      expect(paperMoments(line, { stay }), line).toEqual([{ day: "2026-12-18", time: "20:00" }]);
      expect(clockTimes(line, { stay }), line).toBe(1);
      expect(paperMoments(line), line).toEqual([{ day: "2000-12-18" }]);
    }
    expect(paperMoments("Jan 5, 2027: Cardiology", { stay })).toEqual([{ day: "2027-01-05" }]);
    // No time has 87 minutes, and a comma or "de" before it says a year.
    expect(paperMoments("Dec 18 1987: surgery", { stay })).toEqual([{ day: "1987-12-18" }]);
    expect(paperMoments("Dec 18, 2010: hip surgery", { stay })).toEqual([{ day: "2010-12-18" }]);
    expect(paperMoments("18 de diciembre de 2010: cirugía", { stay })).toEqual([{ day: "2010-12-18" }]);
  });

  it("reads every moment of a line", () => {
    expect(paperMoments("given 11/02/2026 14:10 and 11/02/2026 18:25")).toEqual([
      { day: "2026-11-02", time: "14:10" },
      { day: "2026-11-02", time: "18:25" },
    ]);
    expect(paperMoments("0900, 2100")).toEqual([{ time: "09:00" }, { time: "21:00" }]);
    expect(paperMoments("12/18/2026 0900, 2100")).toEqual([
      { day: "2026-12-18", time: "09:00" },
      { day: "2026-12-18", time: "21:00" },
    ]);
  });
});

describe("the days of a stay", () => {
  const stayOf = (...lines: string[]) =>
    paperStay(
      paperParts({ lines: ["Discharge Instructions", ...lines].map((text) => ({ text })), barcodes: [] }),
    );

  it("reads a time with its seconds whole, and begins none inside another", () => {
    const stay = { from: "2026-12-14", to: "2026-12-19" };
    for (const [words, time] of [
      ["12/18/2026 9:15:00 PM", "21:15"],
      ["12/18/2026 11:05:30 p. m.", "23:05"],
      ["12/18/2026 9:15:00 AM", "09:15"],
      ["12/18/2026 21:15:00", "21:15"],
      ["12/18/2026 Time:9:15 PM", "21:15"],
    ] as const)
      expect(paperMoments(words, { stay }), words).toEqual([{ day: "2026-12-18", time }]);
  });

  it("reads where the person arrived and left, on one line or two", () => {
    expect(stayOf("Arrived: 10/03/2026 9:47 PM Discharged: 10/04/2026 1:12 AM")).toEqual({
      came: "21:47",
      from: "2026-10-03",
      to: "2026-10-04",
    });
    expect(stayOf("Admission date: 11/02/2026", "Discharge date: 11/05/2026")).toEqual({
      from: "2026-11-02",
      to: "2026-11-05",
    });
  });

  it("takes a visit's one day, and never a birth date", () => {
    expect(stayOf("Patient: Sam Sample DOB: 01/02/1950", "Visit date: 02/10/2026")).toEqual({
      from: "2026-02-10",
      to: "2026-02-10",
    });
    expect(stayOf("Date of birth: 01/02/1950")).toEqual({});
  });
});
