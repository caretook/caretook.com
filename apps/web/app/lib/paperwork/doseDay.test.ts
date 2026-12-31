import { describe, expect, test } from "vitest";
import { lacksDay, withDoseDay } from "./doseDay";

const set = (value: string, day: string, filled: string[] = []) => withDoseDay(value, day, filled, false);

describe("one day for a medicine's times", () => {
  test("it goes to the times with no day, and a printed day stays", () => {
    expect(set("2026-12-18T21:00 23:15 06:00", "2026-12-19")).toEqual({
      value: "2026-12-18T21:00 2026-12-19T23:15 2026-12-19T06:00",
      filled: ["2026-12-19T23:15", "2026-12-19T06:00"],
    });
  });

  test("another day moves only the times it filled, not one the person typed since", () => {
    const { filled } = set("21:15 23:15", "2026-12-13");
    expect(set("Dec 13, 2026 9:15 PM, Dec 14, 2026 11:15 PM", "2026-12-12", filled)).toEqual({
      value: "2026-12-12T21:15 2026-12-14T23:15",
      filled: ["2026-12-12T21:15"],
    });
  });

  test("cleared, the times it filled have no day again, and the same moment printed keeps its own", () => {
    const once = set("2026-12-13T21:15 21:15", "2026-12-13");
    const { value } = set(once.value, "", once.filled);
    expect(value.split(" ").sort()).toEqual(["2026-12-13T21:15", "21:15"]);
    expect(lacksDay(value, false)).toBe(true);
    expect(lacksDay(once.value, false)).toBe(false);
  });
});
