import type { DatedLabResult } from "./labHistory.sync";

import { describe, expect, it } from "vitest";
import { collatorFor } from "~/components/print/collator";
import { latestLabResults, latestYearByName } from "./latestLabResults";

const FROM = "2027-01-01T08:00:00.000Z";
const TO = "2027-03-01T08:00:00.000Z";

const dated = (name: string, occurredAt: string, value: number): DatedLabResult => ({
  entryId: `${occurredAt}-${value}`,
  occurredAt,
  timeZone: "UTC",
  allDay: false,
  result: { name, value },
});
const found = (...results: DatedLabResult[]) =>
  latestLabResults(results, { from: FROM, to: TO }).map(({ latest, previous }) => [
    latest.result.name,
    latest.result.value,
    previous?.result.value ?? null,
  ]);

describe("latestLabResults", () => {
  it("gives each test's newest result in the span, whatever name each was saved under", () => {
    expect(
      found(
        dated("Na", "2027-01-10T08:00:00Z", 1),
        dated("Sodium, Serum", "2027-02-10T08:00:00Z", 2),
        dated("Sodium, urine", "2027-01-20T08:00:00Z", 3),
      ),
    ).toEqual([
      ["Sodium, Serum", 2, 1],
      ["Sodium, urine", 3, null],
    ]);
  });

  it("gives both values of a newest report with two names, each with the older report's, never each other's", () => {
    const report = (entryId: string, day: string, ...values: [string, number][]) =>
      values.map(([name, value]) => ({ ...dated(name, `2027-${day}T08:00:00Z`, value), entryId }));
    const newest = report("new", "02-10", ["Sodium", 3], ["Sodium, Serum", 4]);
    expect(found(...newest)).toEqual([
      ["Sodium", 3, null],
      ["Sodium, Serum", 4, null],
    ]);
    // The same name's where the older report has it, else that report's first.
    const older = report("old", "01-10", ["Na", 1], ["sodium, serum", 2]);
    expect(found(...report("oldest", "01-05", ["Sodium", 0]), ...older, ...newest)).toEqual([
      ["Sodium", 3, 1],
      ["Sodium, Serum", 4, 2],
    ]);
  });

  it("counts a result at each end, and none after it", () => {
    expect(found(dated("A", FROM, 1), dated("B", TO, 2))).toEqual([
      ["B", 2, null],
      ["A", 1, null],
    ]);
    expect(found(dated("A", FROM, 1), dated("A", "2027-03-01T08:00:00.001Z", 2))).toEqual([["A", 1, null]]);
  });

  it("finds the one before from any time, and leaves out a test with nothing in the span", () => {
    const old = dated("A", "2019-05-01T08:00:00Z", 1);
    expect(found(old)).toEqual([]);
    expect(found(dated("A", TO, 2), old, dated("A", "2018-05-01T08:00:00Z", 0))).toEqual([["A", 2, 1]]);
  });

  it("counts an all-day report on the span's first day, though it starts at that day's midnight", () => {
    const allDay = (name: string, occurredAt: string, timeZone: string) => ({
      ...dated(name, occurredAt, 1),
      allDay: true,
      timeZone,
    });
    expect(
      found(
        allDay("Same day", "2027-01-01T00:00:00Z", "UTC"),
        // Midnight of Jan 1 in Auckland (still Dec 31 in UTC): FROM's day in its own zone.
        allDay("Auckland", "2026-12-31T11:00:00Z", "Pacific/Auckland"),
        allDay("Day before", "2026-12-31T00:00:00Z", "UTC"),
        dated("Timed, before", "2027-01-01T07:59:59Z", 1),
      ).map(([name]) => name),
    ).toEqual(["Same day", "Auckland"]);
  });

  it("finds an all-day report on the first day behind a timed one of that day from before the span", () => {
    const allDay = { ...dated("Na", "2027-01-01T00:00:00Z", 1), allDay: true };
    const between = { ...dated("Potassium", "2027-01-01T05:00:00Z", 3), allDay: true };
    // The one left out gives its test no earlier place either.
    expect(found(allDay, between, dated("Sodium", "2027-01-01T07:00:00Z", 2))).toEqual([
      ["Potassium", 3, null],
      ["Na", 1, null],
    ]);
  });

  it("reads the span's first day in the recipient's zone when given (B-3102)", () => {
    // A visit at 23:00 on Dec 31 in Los Angeles: already Jan 1 in UTC.
    const visit = "2027-01-01T07:00:00.000Z";
    const allDay = (name: string, occurredAt: string) => ({
      ...dated(name, occurredAt, 1),
      allDay: true,
    });
    const reports = [
      allDay("Visit day", "2026-12-31T00:00:00Z"),
      allDay("Day before", "2026-12-30T00:00:00Z"),
    ];
    const names = (dayZone?: string) =>
      latestLabResults(reports, { from: visit, to: TO, dayZone }).map(({ latest }) => latest.result.name);
    expect(names("America/Los_Angeles")).toEqual(["Visit day"]);
    // Without one, the report's own zone: there the visit is on Jan 1.
    expect(names()).toEqual([]);
  });
});

describe("latestYearByName", () => {
  it("sorts by name in the sheet's language, not the device's", () => {
    const results = [dated("Nz", TO, 1), dated("Ñame", TO, 2)];
    const names = (language: string) =>
      latestYearByName(results, new Date(TO), collatorFor(language)).map(({ result }) => result.name);
    expect(names("es")).toEqual(["Nz", "Ñame"]);
    expect(names("en")).toEqual(["Ñame", "Nz"]);
  });
});
