import { describe, expect, test } from "vitest";
import { isUnsureDay, keptTimes, lacksDay, withDoseDay } from "./doseDay";

const set = (value: string, day: string, filled: string[] = []) => withDoseDay(value, day, filled, false);

describe("one day for a medicine's times", () => {
  test("it goes to the times with no day, and a printed day stays", () => {
    expect(set("2026-12-18T21:00 23:15 06:00", "2026-12-19")).toEqual({
      value: "2026-12-18T21:00 2026-12-19T23:15 2026-12-19T06:00",
      filled: ["2026-12-19T23:15", "2026-12-19T06:00"],
    });
  });

  test("another day moves only the times it filled, not one the person typed since", () => {
    const { filled } = set("21:15 23:15", "2026-12-13")!;
    expect(set("Dec 13, 2026 9:15 PM, Dec 14, 2026 11:15 PM", "2026-12-12", filled)).toEqual({
      value: "2026-12-12T21:15 2026-12-14T23:15",
      filled: ["2026-12-12T21:15"],
    });
  });

  test("cleared beside a time the person dated, the other has no day once kept", () => {
    const { filled } = set("21:15 23:15", "2026-12-13")!;
    const cleared = set("Dec 14, 2026 9:15 PM, Dec 13, 2026 11:15 PM", "", filled)!;
    expect(keptTimes(cleared.value, undefined, false)).toBe("2026-12-14T21:15 23:15");
    expect(keptTimes("21:15 Dec 14, 2026", undefined, false)).toBe("2026-12-14T21:15");
    expect(keptTimes("9:15 PM", { from: "2026-12-18", to: "2026-12-18" }, false)).toBe("2026-12-18T21:15");
  });

  test("a year not typed out is no day yet, and a time half typed leaves the box alone", () => {
    expect(set("21:15", "0026-12-13")).toEqual({ value: "21:15", filled: [] });
    expect(set("9:15 PM, 11:1", "2026-12-13")).toBeNull();
    expect(set("in the evening", "2026-12-13")).toBeNull();
  });

  test("a time that may be either day's is told from one that says its day", () => {
    expect(isUnsureDay("21:15 Dec 14, 2026 22:15")).toBe(true);
    expect(isUnsureDay("21:15 Dec 14, 2026, 22:15")).toBe(false);
    // As a row keeps them: each has its day, or none.
    expect(isUnsureDay("21:15 2026-12-14T22:15 23:15")).toBe(false);
  });

  test.each([
    "9:15 PM, 11",
    "9:15 PM 11",
    "9:15 PM and 11",
    "9:15 PM, 11:75",
    "9:15 PM, 11.15",
    "9:15 PM, 11-15",
    "9:15 PM, 11/1",
    "9:15 PM, Dec 13",
    "9:15 PM, 13 PM",
    "9:15 PM and 13 PM",
    "9:15 PM, bedtime",
    "Dec 13, 2026 9:15 PM, Dec 13, 2026 11:1",
    "Dec 13, 2026 9:15 PM, Dec 13, 2026",
    "9.15",
    "13.15 PM",
    "9:15 PM, 1175",
    "9:15 PM 1175",
    "9:15 PM and 11/1",
    "9:15 PM 11/1",
    "9:15 PM Dec 13",
    "9:15 PM (11:1)",
    "9:15 PM (11/1)",
    "9:15 PM, 12/14, 10 PM",
    "9:15 PM x 11:1",
    "3 noon",
    "21:15:7",
    "12 noon and 13 PM",
    "9:15 PM 11 - 2 tabs",
    "12 noon 13.15 PM",
    "9:15 PM (11)",
    "9:15 PM (11-1)",
    "9:15 PM and 11 given",
    "9:15 PM and 11/1 given",
    "9 PM (930)",
    "13:75 at noon",
    "13 PM at noon",
    // Either day's.
    "21:15 Dec 14, 2026 22:15",
    "8:00 AM Dec 14, 2026 9:15 PM",
    "21:15 Dec 14, 2026 22:15 Dec 15, 2026 23:15",
    "Dec 14, 2026, 8:00 AM, 2 PM Dec 15, 2026, 8:00 AM",
    // An amount, or 11:25.
    "9 PM (11.25)",
    "9 PM (9.25)",
    "9 PM (1.25)",
    "9 PM (10.30/50)",
  ])("%s is half typed: the box is left alone", (value) => {
    expect(set(value, "2026-12-13")).toBeNull();
  });

  test.each([
    ["Dec 14, 2026, 9:15 PM, 11 PM", "2026-12-14T21:15 2026-12-13T23:00"],
    ["Sunday, Dec 14, 2026 9:15 PM", "2026-12-14T21:15"],
    ["14 dic 2026 9:15 p. m., 11:15 p. m.", "2026-12-14T21:15 2026-12-13T23:15"],
    ["12/14/2026 9:15 PM, 11:15 PM", "2026-12-14T21:15 2026-12-13T23:15"],
    ["Sunday, 9:15 PM", "2026-12-13T21:15"],
    ["21h15", "2026-12-13T21:15"],
    ["9:15 PM (2 tabs)", "2026-12-13T21:15"],
    ["9:15 PM, 9:15 PM", "2026-12-13T21:15 2026-12-13T21:15"],
    ["9 PM, noon", "2026-12-13T21:00 2026-12-13T12:00"],
    ["Dec 13, 9:15 PM, 11:15 PM", "2026-12-13T21:15 2026-12-13T23:15"],
    ["9.15 PM", "2026-12-13T21:15"],
    ["9:15 PM, 11.15 PM", "2026-12-13T21:15 2026-12-13T23:15"],
    ["9:15 PM, 2315", "2026-12-13T21:15 2026-12-13T23:15"],
    ["Dec 14, 2026, 2115", "2026-12-14T21:15"],
    ["14 de dic de 2026, 9:15 PM", "2026-12-14T21:15"],
    ["12 noon", "2026-12-13T12:00"],
    ["12 midnight", "2026-12-13T00:00"],
    ["12 del mediodía", "2026-12-13T12:00"],
    ["21:15:00", "2026-12-13T21:15"],
    ["9 PM x2", "2026-12-13T21:00"],
    ["9 PM (2)", "2026-12-13T21:00"],
    ["9 PM 1/2 tab", "2026-12-13T21:00"],
    ["21:15 Dec 14, 2026", "2026-12-14T21:15"],
    ["12:00 noon and 9 PM", "2026-12-13T12:00 2026-12-13T21:00"],
    ["9 PM (2-3 tabs)", "2026-12-13T21:00"],
    ["9 PM (5-325 mg)", "2026-12-13T21:00"],
    ["9 PM (10/325)", "2026-12-13T21:00"],
    ["9 PM (2.5)", "2026-12-13T21:00"],
    ["9 PM (1/2)", "2026-12-13T21:00"],
    ["9 PM 10 grams", "2026-12-13T21:00"],
    ["3:15 in the afternoon", "2026-12-13T15:15"],
    ["12:00 at noon", "2026-12-13T12:00"],
    ["12:00 at midnight", "2026-12-13T00:00"],
    ["21:15 - 2 tabs", "2026-12-13T21:15"],
    ["9 PM (2 - 3 tabs)", "2026-12-13T21:00"],
    ["9 PM 10 gotas", "2026-12-13T21:00"],
    ["9 PM 5 gtt", "2026-12-13T21:00"],
    ["12/13, 9:15 PM", "2026-12-13T21:15"],
    ["12/13 9:15 PM", "2026-12-13T21:15"],
    ["9 PM (100)", "2026-12-13T21:00"],
    ["9 PM (250)", "2026-12-13T21:00"],
    ["9 PM (7.5/325)", "2026-12-13T21:00"],
    ["9 PM (6.25/50)", "2026-12-13T21:00"],
    ["9 PM (12.5)", "2026-12-13T21:00"],
    ["9 PM (2-3)", "2026-12-13T21:00"],
    ["9 PM (take 10 - 20 mg)", "2026-12-13T21:00"],
    ["9 PM 5 gr", "2026-12-13T21:00"],
    ["9 PM 2 granules", "2026-12-13T21:00"],
    ["9 PM 2 gummies", "2026-12-13T21:00"],
    ["9 PM 10 meq", "2026-12-13T21:00"],
    ["21:15 Dec 14, 2026, 22:15", "2026-12-14T21:15 2026-12-13T22:15"],
    ["21:15 Dec 14, 2026 22:15 Dec 15, 2026", "2026-12-14T21:15 2026-12-15T22:15"],
    ["Dec 14, 2026 21:15 Dec 15, 2026 22:15", "2026-12-14T21:15 2026-12-15T22:15"],
    ["Dec 14, 2026 at 9:15 PM Dec 15, 2026 at 10:15 PM", "2026-12-14T21:15 2026-12-15T22:15"],
    [
      "12/14/2026 8:00 AM 9:15 PM 12/15/2026 8:00 AM 9:15 PM",
      "2026-12-14T08:00 2026-12-14T21:15 2026-12-15T08:00 2026-12-15T21:15",
    ],
    ["8:00 21:15 on Dec 14, 2026", "2026-12-13T08:00 2026-12-14T21:15"],
    ["8:00 14:00 21:15 Dec 14, 2026", "2026-12-13T08:00 2026-12-13T14:00 2026-12-14T21:15"],
    ["9 PM (6.25)", "2026-12-13T21:00"],
    ["9 PM (0.25)", "2026-12-13T21:00"],
    ["9 PM (12.5/50)", "2026-12-13T21:00"],
    ["21:15 14 Dec 2026", "2026-12-14T21:15"],
    ["21:15 12/14/2026", "2026-12-14T21:15"],
    ["21h15 Dec 14, 2026", "2026-12-14T21:15"],
    ["21:15:00 Dec 14, 2026", "2026-12-14T21:15"],
    ["noon Dec 14, 2026, 21:15", "2026-12-14T12:00 2026-12-13T21:15"],
    ["12:00 noon Dec 14, 2026, 21:15", "2026-12-14T12:00 2026-12-13T21:15"],
    ["midnight Dec 14, 2026, 21:15", "2026-12-14T00:00 2026-12-13T21:15"],
    ["2115 Dec 14, 2026, 22:15", "2026-12-14T21:15 2026-12-13T22:15"],
    ["21:15 Sun Dec 14, 2026, 22:15", "2026-12-14T21:15 2026-12-13T22:15"],
    ["21:15 on Sunday, Dec 14, 2026, 22:15", "2026-12-14T21:15 2026-12-13T22:15"],
    ["21:15 2026-12-14", "2026-12-14T21:15"],
    ["22:15, 21:15 2026-12-14", "2026-12-13T22:15 2026-12-14T21:15"],
    ["Dec 14, 2026, 8:00 AM, Dec 15, 2026, 8:00 AM", "2026-12-14T08:00 2026-12-15T08:00"],
  ])("%s is whole", (value, now) => {
    expect(set(value, "2026-12-13")?.value).toBe(now);
  });

  test("cleared, the times it filled have no day again, and the same moment printed keeps its own", () => {
    const once = set("2026-12-13T21:15 21:15", "2026-12-13")!;
    const { value } = set(once.value, "", once.filled)!;
    expect(value.split(" ").sort()).toEqual(["2026-12-13T21:15", "21:15"]);
    expect(lacksDay(value, false)).toBe(true);
    expect(lacksDay(once.value, false)).toBe(false);
  });
});
