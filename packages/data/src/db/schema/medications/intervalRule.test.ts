import { describe, expect, it } from "vitest";
import { intervalRuleZSchema, intervalWindowMinutes } from "./intervalRule";
import { intervalText } from "./intervalText";

const rule = { everyMinutes: 240, from: "due", startsAt: "2026-11-19T16:00:00.000Z" };

const issuePaths = (value: unknown) =>
  intervalRuleZSchema.safeParse(value).error?.issues.map((i) => i.path.join(".")) ?? [];

describe("intervalRuleZSchema", () => {
  it("accepts 1 hour and 24 hours, refuses 0 and 25", () => {
    expect(intervalRuleZSchema.safeParse({ ...rule, everyMinutes: 60 }).success).toBe(true);
    expect(intervalRuleZSchema.safeParse({ ...rule, everyMinutes: 1440 }).success).toBe(true);
    expect(issuePaths({ ...rule, everyMinutes: 0 })).toEqual(["everyMinutes"]);
    expect(issuePaths({ ...rule, everyMinutes: 1500 })).toEqual(["everyMinutes"]);
  });

  it("refuses part hours", () => {
    expect(issuePaths({ ...rule, everyMinutes: 90 })).toEqual(["everyMinutes"]);
  });

  it("takes from due or from given, nothing else", () => {
    expect(intervalRuleZSchema.parse({ ...rule, from: "given" }).from).toBe("given");
    expect(intervalRuleZSchema.parse(rule).from).toBe("due");
    expect(issuePaths({ ...rule, from: "taken" })).toEqual(["from"]);
  });

  it("refuses a bad startsAt at its path, and stores a good one as UTC", () => {
    expect(issuePaths({ ...rule, startsAt: "tomorrow at 8" })).toEqual(["startsAt"]);
    expect(issuePaths({ ...rule, startsAt: "2026-11-19" })).toEqual(["startsAt"]);
    expect(intervalRuleZSchema.parse({ ...rule, startsAt: "2026-11-19T08:00:00-08:00" }).startsAt).toBe(
      "2026-11-19T16:00:00.000Z",
    );
  });

  it("refuses unknown keys", () => {
    expect(intervalRuleZSchema.safeParse({ ...rule, extra: 1 }).success).toBe(false);
  });
});

describe("intervalWindowMinutes", () => {
  it("is the smaller of 120 and half the interval", () => {
    expect(intervalWindowMinutes(60)).toBe(30);
    expect(intervalWindowMinutes(120)).toBe(60);
    expect(intervalWindowMinutes(240)).toBe(120);
    expect(intervalWindowMinutes(720)).toBe(120);
  });
});

describe("intervalText", () => {
  it("names the hours and the anchor", () => {
    expect(intervalText({ everyMinutes: 240, from: "given" })).toBe("every 4 hours, from when given");
    expect(intervalText({ everyMinutes: 240, from: "due" })).toBe("every 4 hours, from the due time");
    expect(intervalText({ everyMinutes: 60, from: "due" })).toBe("every hour, from the due time");
  });
});
