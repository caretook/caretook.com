import { describe, expect, it } from "vitest";
import { daysBetween, moveDate, moveInstant, moveRule } from "./dateShift";

describe("daysBetween", () => {
  it("counts forwards, backwards and across a month end", () => {
    expect(daysBetween("2026-01-01", "2026-01-11")).toBe(10);
    expect(daysBetween("2026-01-11", "2026-01-01")).toBe(-10);
    expect(daysBetween("2026-01-30", "2026-03-02")).toBe(31);
    expect(daysBetween("2026-05-05", "2026-05-05")).toBe(0);
  });
});

describe("moveInstant", () => {
  it("keeps 08:00 New York time across the March change", () => {
    // 08:00 EST on 2026-03-07 is 13:00Z; the change is on the 8th, so 08:00 EDT is 12:00Z.
    expect(moveInstant("2026-03-07T13:00:00.000Z", 3, "America/New_York")).toBe("2026-03-10T12:00:00.000Z");
    expect(moveInstant("2026-03-10T12:00:00.000Z", -3, "America/New_York")).toBe("2026-03-07T13:00:00.000Z");
  });

  it("keeps the input's form", () => {
    expect(moveInstant("2026-06-01T12:00:00Z", 1, "America/New_York")).toBe("2026-06-02T12:00:00Z");
  });
});

describe("moveDate", () => {
  it("crosses a year end", () => {
    expect(moveDate("2026-12-30", 3)).toBe("2027-01-02");
    expect(moveDate("2027-01-02", -3)).toBe("2026-12-30");
  });
});

describe("moveRule", () => {
  it("turns BYDAY weekdays by the days mod 7", () => {
    expect(moveRule("FREQ=WEEKLY;BYDAY=MO,TH", 2)).toBe("FREQ=WEEKLY;BYDAY=WE,SA");
    expect(moveRule("FREQ=WEEKLY;BYDAY=MO,TH", 7)).toBe("FREQ=WEEKLY;BYDAY=MO,TH");
    expect(moveRule("FREQ=WEEKLY;BYDAY=MO,TH", -1)).toBe("FREQ=WEEKLY;BYDAY=SU,WE");
    expect(moveRule("FREQ=MONTHLY;BYDAY=1MO", 2)).toBe("FREQ=MONTHLY;BYDAY=1WE");
  });

  it("moves an UNTIL in both forms", () => {
    expect(moveRule("FREQ=DAILY;UNTIL=20261230", 3)).toBe("FREQ=DAILY;UNTIL=20270102");
    expect(moveRule("FREQ=DAILY;UNTIL=20261230T120000Z", 3)).toBe("FREQ=DAILY;UNTIL=20270102T120000Z");
  });

  it("keeps BYMONTHDAY and other parts", () => {
    expect(moveRule("FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=15", 5)).toBe(
      "FREQ=MONTHLY;INTERVAL=2;BYMONTHDAY=15",
    );
  });
});
