import type { FixturePage } from "./pages.fixture";
import type { ScanLine } from "./scanText";

import { describe, expect, it } from "vitest";
import { drugNames, matchDrug, nearestDrugs } from "./drugMatch";
import { medicationListTarget } from "./medicationListTarget";
import { MEDICATION_PAGES, OTHER_PAGES, PAGE_DRUGS } from "./pages.fixture";
import { level, scanTokens } from "./scanText";

const NAMES = drugNames(PAGE_DRUGS);
const target = medicationListTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  passes: [],
  now: () => new Date("2026-12-23T18:00:00Z"),
});

/** As the phone hands a still over: turned level (`textCapture.ts`). */
const rowsOf = (lines: readonly ScanLine[]) => target.readRows({ lines: level(lines), barcodes: [] });
const said = (values: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [key, scanTokens(value ?? "").join(" ")]));
const asRead = (lines: readonly ScanLine[]) =>
  rowsOf(lines).map(({ reading, doubt }) => ({
    values: said(reading.values),
    unsure: [...reading.unsure].sort(),
    doubt: doubt ?? null,
  }));
const asRight = ({ rows }: FixturePage) =>
  rows.map(({ values, unsure = [], doubt }) => ({
    values: said(values),
    unsure: [...unsure].sort(),
    doubt: doubt ?? null,
  }));

describe("medicationListTarget", () => {
  it.each(MEDICATION_PAGES.map((page) => [page.id, page] as const))("reads page %s", (_, page) => {
    expect(asRead(page.lines)).toEqual(asRight(page));
  });

  it("reads the person the page is about into no field", () => {
    const page = MEDICATION_PAGES.find(({ id }) => id === "PharmacyTable")!;
    expect(page.lines.map((line) => line.text).join(" ")).toContain("SAMPLEWOOD");
    const read = JSON.stringify(rowsOf(page.lines).map(({ reading }) => reading));
    expect(read).not.toMatch(/samplewood|1948|sample lane/i);
  });

  it.each(OTHER_PAGES.map((page) => [page.id, page] as const))("reads nothing from page %s", (_, page) => {
    expect(asRead(page.lines)).toEqual([]);
  });
});
