import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "./reviewRows";

import { describe, expect, it } from "vitest";
import { furtherRows, standingOver, workedRows } from "./furtherRows";
import {
  asksLook,
  doneRow,
  editRow,
  holdsOf,
  reviewRows,
  rowsOver,
  settleRow,
  tickRow,
  weighAgain,
} from "./reviewRows";

// A file's rows with more of its pages read, over those the check opened with. Every name is made up or common.

type Key = "name" | "strength" | "directions";
const row = (
  source: string,
  values: Partial<Record<Key, string>>,
  more: Partial<ScanRow<Key>> & { unsure?: Key[] } = {},
): ScanRow<Key> => {
  const { unsure = [], ...rest } = more;
  return { reading: { values, unsure }, source, ...rest };
};
const RULES: ReviewRules<Key> = {
  name: "name",
  apart: "directions",
  isHere: () => false,
  same: ({ name, strength }) => `${name} ${strength}`,
};
const ASPIRIN = row("Aspirin 81 mg", { name: "Aspirin", strength: "81 mg" });
const SENNA = row("Senna 8.6 mg", { name: "Senna", strength: "8.6 mg" });
const ZINC = row("Zinc 50 mg", { name: "Zinc", strength: "50 mg" });
const names = (rows: readonly ScanRow<Key>[]) => rows.map(({ reading }) => reading.values.name);

describe("furtherRows", () => {
  it("keeps every row's place and puts the new ones last, whatever order the file gives", () => {
    const read = furtherRows([ASPIRIN, SENNA], [ZINC, SENNA, ASPIRIN], "name");
    expect(names(read.found)).toEqual(["Aspirin", "Senna", "Zinc"]);
    expect(read).toMatchObject({ added: 1, changed: new Set() });
  });

  it("takes a row printed once more for a new one, and never drops one it reads no more", () => {
    const read = furtherRows([ASPIRIN, SENNA], [ASPIRIN, ASPIRIN], "name");
    expect(names(read.found)).toEqual(["Aspirin", "Senna", "Aspirin"]);
  });

  it("knows a medicine whose lines go on over a later page, and says it changed", () => {
    const both = row("Aspirin 81 mg\nAspirin 325 mg", { name: "Aspirin" }, { unsure: ["strength"] });
    const read = furtherRows([SENNA, ASPIRIN], [both, SENNA], "name");
    expect(read.found).toEqual([SENNA, both]);
    expect(read).toMatchObject({ added: 0, changed: new Set([1]) });
  });

  it("never takes another name's row that holds the same line for it", () => {
    const shared = row("Once daily", { name: "Aspirin" });
    const other = row("Once daily\nZinc", { name: "Zinc" });
    expect(furtherRows([shared], [other], "name")).toMatchObject({ added: 1, found: [shared, other] });
  });

  it("says so where a later page gives a row printed as before another value", () => {
    const said = row(ASPIRIN.source, { ...ASPIRIN.reading.values, directions: "1 daily" });
    expect(furtherRows([ASPIRIN], [said], "name")).toMatchObject({ changed: new Set([0]), found: [said] });
  });

  it("says so where a later page puts a doubt on a row printed as before", () => {
    const held = { ...ASPIRIN, doubt: "page" as const };
    expect(furtherRows([ASPIRIN], [held], "name")).toMatchObject({ changed: new Set([0]), found: [held] });
  });
});

describe("the rows a check opens with again", () => {
  const again = (
    now: ScanRow<Key>,
    work: (rows: ReturnType<typeof reviewRows<Key>>) => ReturnType<typeof reviewRows<Key>>,
    before = ASPIRIN,
  ) => {
    const opened = reviewRows([before], RULES);
    const rows = work(opened);
    const next = furtherRows([before], [now], "name");
    return standingOver(rows, workedRows(rows, opened), [before], next, "directions")[0];
  };
  const TWO = row("Aspirin 81 mg\nAspirin 325 mg", { name: "Aspirin" }, { unsure: ["strength"] });

  it("leaves out one nobody worked on that says more now: it opens as it now reads", () => {
    expect(again(TWO, (rows) => rows)).toBeUndefined();
  });

  it("keeps a tick taken off where a later page prints the same", () => {
    expect(again(ASPIRIN, (rows) => tickRow(rows, 0, RULES))).toMatchObject({
      ticked: false,
      unticked: true,
    });
  });

  it("keeps what the person typed, and doesn't ask about it again", () => {
    const typed = again(TWO, (rows) => editRow(rows, 0, "strength", "100 mg", RULES));
    expect(typed).toMatchObject({ values: { strength: "100 mg" }, unsure: [], ticked: true });
  });

  it("asks for a look, its tick off, where a later page puts in doubt what the person didn't say", () => {
    const named = again(TWO, (rows) => editRow(rows, 0, "name", "Aspirin EC", RULES));
    expect(named).toMatchObject({ values: { name: "Aspirin EC" }, unsure: ["strength"], ticked: false });
  });

  it("asks for a look, its tick off, where a value they ticked and didn't type now reads otherwise", () => {
    const now = row(`${ASPIRIN.source}\nAspirin 325 mg`, { name: "Aspirin", strength: "325 mg" });
    const ticked = again(now, (rows) =>
      rows.map((one) => ({ ...one, own: true, checked: true, edited: true })),
    );
    expect(ticked).toMatchObject({ values: { strength: "325 mg" }, ticked: false, checked: undefined });
    expect(holdsOf(ticked!, RULES)).toEqual(["lines"]);
    const typed = again(now, (rows) => editRow(rows, 0, "strength", "100 mg", RULES));
    expect(typed).toMatchObject({ values: { strength: "100 mg" }, ticked: true });
    // Left unticked, it has no tick to ask about again.
    const off = again(now, (rows) => tickRow(rows, 0, RULES));
    expect(off).toMatchObject({ ticked: false, unticked: true, doubt: null });
  });

  it("asks again about a row ticked over what stood against it, keeps saying that, and a look ticks it", () => {
    const now = row(`${ASPIRIN.source}\nAspirin 325 mg`, { name: "Aspirin", strength: "325 mg" });
    const over: [Partial<ReviewRow<Key>>, Partial<ReviewRow<Key>>][] = [
      [{ doubt: "stopped" }, { doubt: "stopped" }],
      [{ doubt: "past" }, { doubt: "past" }],
      [{ doubt: "missed" }, { doubt: "unsure" }],
      [{ twice: true }, { twice: true }],
      [
        { here: "other", as: "new" },
        { here: "other", as: "new" },
      ],
    ];
    for (const [stood, stays] of over) {
      const asked = again(now, (rows) =>
        rows.map((one) => ({ ...one, ...stood, ticked: true, own: true as const })),
      )!;
      expect(asked).toMatchObject({ ...stays, values: { strength: "325 mg" }, ticked: false });
      expect(asksLook(asked, RULES)).toBe(true);
      const [looked] = doneRow([asked], 0, RULES);
      expect(looked).toMatchObject({ ticked: true, again: undefined });
    }
  });

  it("asks again about one ticked over an entry the group has, as the check weighs it anew", () => {
    // The group has Aspirin in two strengths, neither of them the one the later page gives.
    const rules: ReviewRules<Key> = {
      ...RULES,
      isHere: ({ strength }) => (strength ? "other" : "here"),
    };
    const before = row("Aspirin", { name: "Aspirin" });
    const now = row("Aspirin\nAspirin 325 mg", { name: "Aspirin", strength: "325 mg" });
    const rows = tickRow(reviewRows([before], rules), 0, rules);
    const next = furtherRows([before], [now], "name");
    const stood = standingOver(rows, new Set([0]), [before], next, "directions");
    const [asked] = rowsOver(next.found, weighAgain(stood, rules), rules, 1);
    expect(asked).toMatchObject({ here: "other", ticked: false });
    expect(asksLook(asked!, rules)).toBe(true);
    expect(doneRow([asked!], 0, rules)[0]?.ticked).toBe(true);
  });

  it("asks about a value they said was right that now reads otherwise, while another is still asked", () => {
    const before = row("Asprin 81 mg?", ASPIRIN.reading.values, {
      unsure: ["name", "strength"],
      doubt: "unsure",
      byField: true,
    });
    const now = row(
      `${before.source}\nAspirin 325 mg`,
      { name: "Aspirin", strength: "325 mg" },
      { unsure: ["name"], doubt: "unsure", byField: true },
    );
    // A page between that is sure of the same value changes nothing of it.
    const sure = row(before.source, before.reading.values, {
      unsure: ["name"],
      doubt: "unsure",
      byField: true,
    });
    const settled = again(now, (rows) => settleRow(rows, 0, "strength", RULES), before)!;
    const [kept] = settleRow(reviewRows([before], RULES), 0, "strength", RULES);
    const [late] = standingOver(
      [kept!],
      new Set([0]),
      [sure],
      furtherRows([sure], [now], "name"),
      "directions",
    );
    expect(holdsOf(late!, RULES)).toContain("lines");
    expect(settled).toMatchObject({ values: { strength: "325 mg" }, unsure: ["name"], ticked: false });
    const [named] = settleRow([settled], 0, "name", RULES);
    expect(named?.ticked).toBe(false);
    expect(asksLook(named!, RULES)).toBe(true);
  });

  it("asks for the directions again where they read otherwise, and leaves the tick", () => {
    const before = row("Aspirin 81 mg\n1 daily", { ...ASPIRIN.reading.values, directions: "1 daily" });
    const now = row("Aspirin 81 mg\n1 daily\n2 daily", { ...ASPIRIN.reading.values, directions: "2 daily" });
    const said = again(now, (rows) => rows.map((one) => ({ ...one, said: true, own: true })), before);
    expect(said).toMatchObject({ values: { directions: "2 daily" }, ticked: true, said: undefined });
  });
});
