import { describe, expect, it } from "vitest";
import {
  clearDay,
  clearQuery,
  normalizeQuery,
  readDay,
  readQuery,
  setDay,
  setQuery,
} from "./timelineFilters";

const ALEX = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("the search (?q=)", () => {
  it("reads the text, trimmed, with runs of spaces as one", () => {
    expect(readQuery("?q=fall")).toBe("fall");
    expect(readQuery("?q=%20%20blood%20%20%20pressure%20")).toBe("blood pressure");
    expect(readQuery("?q=")).toBe("");
    expect(readQuery("?q=%20%20")).toBe("");
    expect(readQuery("")).toBe("");
  });

  it("keeps quotes and exclusions as typed", () => {
    expect(readQuery(`?q=${encodeURIComponent('"blood pressure" -pain')}`)).toBe('"blood pressure" -pain');
  });

  it("caps the text at 200 characters", () => {
    const long = "a".repeat(250);
    expect(readQuery(`?q=${long}`)).toHaveLength(200);
    expect(setQuery("", long)).toBe(`?q=${"a".repeat(200)}`);
    expect(normalizeQuery(`${"b".repeat(199)} c`)).toBe("b".repeat(199));
  });

  it("sets the search after the kind and author, before other parameters", () => {
    expect(setQuery("", "fall")).toBe("?q=fall");
    expect(setQuery(`?upcoming=1&author=${ALEX}&kind=note`, "fall")).toBe(
      `?kind=note&author=${ALEX}&q=fall&upcoming=1`,
    );
    expect(setQuery("", "blood pressure")).toBe("?q=blood+pressure");
  });

  it("replaces another search, trimmed", () => {
    expect(setQuery("?q=fall", "  walk ")).toBe("?q=walk");
  });

  it("returns the same search when the text is the same once trimmed", () => {
    expect(setQuery("?q=fall", "fall ")).toBe("?q=fall");
    expect(setQuery("", "   ")).toBe("");
    expect(setQuery("?kind=note", "")).toBe("?kind=note");
  });

  it("clears the search with blank text, or clearQuery, keeping the other filters", () => {
    expect(setQuery("?kind=note&q=fall", " ")).toBe("?kind=note");
    expect(clearQuery(`?kind=note&author=${ALEX}&q=fall&upcoming=1`)).toBe(
      `?kind=note&author=${ALEX}&upcoming=1`,
    );
    expect(clearQuery("?kind=note")).toBe("?kind=note");
  });

  it("keeps every choice, repeated ones included, as it stands", () => {
    const period = "3f2b8c1e-5d1a-4c2e-9a77-0b6f3c1e0042";
    const on = `?kind=note&kind=dose&author=${ALEX}&q=knee&period=${period}&tag=a&tag=b`;
    expect(setQuery(on, "hip")).toBe(on.replace("knee", "hip"));
    expect(clearQuery(on)).toBe(on.replace("&q=knee", ""));
  });
});

describe("the day jump (?day=)", () => {
  const TODAY = "2026-11-23";

  it.each([
    ["a past day", "?day=2026-11-03", "2026-11-03"],
    ["today", "?day=2026-11-23", "2026-11-23"],
    ["a leap day", "?day=2024-02-29", "2024-02-29"],
    ["beside a filter", "?kind=note&day=2026-11-03", "2026-11-03"],
    ["no day", "", null],
    ["tomorrow", "?day=2026-11-24", null],
    ["malformed", "?day=Nov-3", null],
    ["no leading zeros", "?day=2026-11-3", null],
    ["a time on it", "?day=2026-11-03T10:00", null],
    ["an impossible date", "?day=2026-02-30", null],
    ["not a leap year", "?day=2026-02-29", null],
    ["month 13", "?day=2026-13-01", null],
    ["beside a search", "?q=bp&day=2026-11-03", null],
  ])("reads %s", (_name, search, day) => {
    expect(readDay(search, TODAY)).toBe(day);
  });

  it("setting a day keeps the choices, and ends a search", () => {
    expect(setDay(`?kind=vital&author=${ALEX}&vital=heartRate`, "2026-11-03")).toBe(
      `?kind=vital&author=${ALEX}&vital=heartRate&day=2026-11-03`,
    );
    expect(setDay("?kind=note&q=walk", "2026-11-03")).toBe("?kind=note&day=2026-11-03");
  });

  it("setting another day replaces it; an invalid day changes nothing", () => {
    expect(setDay("?day=2026-11-03", "2026-10-01")).toBe("?day=2026-10-01");
    expect(setDay("?day=2026-11-03", "2026-02-30")).toBe("?day=2026-11-03");
  });

  it("keeps parameters it doesn't own", () => {
    expect(new URLSearchParams(setDay("?other=1", "2026-11-03")).get("other")).toBe("1");
  });

  it("a changed search clears the day; the same one changes nothing", () => {
    expect(setQuery("?kind=note&day=2026-11-03", "walk")).toBe("?kind=note&q=walk");
    expect(clearQuery("?kind=note&day=2026-11-03")).toBe("?kind=note&day=2026-11-03");
  });

  it("clearing the day keeps the filters", () => {
    expect(clearDay("?kind=note&day=2026-11-03")).toBe("?kind=note");
    expect(clearDay("?day=2026-11-03")).toBe("");
    expect(clearDay("?kind=note")).toBe("?kind=note");
  });
});
