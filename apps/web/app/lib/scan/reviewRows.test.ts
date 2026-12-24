import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRules } from "./reviewRows";

import { describe, expect, it } from "vitest";
import { editRow, reviewRows, tickedRows, tickRow } from "./reviewRows";

type Key = "name" | "strength";
const row = (name: string | null, strength?: string, more: Partial<ScanRow<Key>> = {}): ScanRow<Key> => ({
  reading: { values: { ...(name && { name }), ...(strength && { strength }) }, unsure: [] },
  source: `${name} ${strength}`,
  ...more,
});
const RULES: ReviewRules<Key> = {
  name: "name",
  isHere: ({ name, strength }) => (name === "Aspirin" ? (strength === "81 mg" ? "here" : "other") : false),
  same: ({ name, strength }) => (name ? `${name} ${strength}` : ""),
};
const ticks = (rows: readonly { ticked: boolean }[]) => rows.map((one) => one.ticked);

describe("reviewRows", () => {
  it("ticks only a row with its name, nothing unsure, no doubt, not here and not twice", () => {
    const rows = reviewRows(
      [
        row("Lisinopril", "10 mg"),
        row(null, "25 mg"),
        row("Metformin", undefined, { reading: { values: { name: "Metformin" }, unsure: ["strength"] } }),
        row("Warfarin", "5 mg", { doubt: "stopped" }),
        row("Losartan", "50 mg", { doubt: "unsure" }),
        row("Aspirin", "81 mg"),
        row("Aspirin", "325 mg"),
        row("Lisinopril", "10 mg"),
      ],
      RULES,
    );
    expect(ticks(rows)).toEqual([true, false, false, false, false, false, false, false]);
    expect(rows.map((one) => one.here)).toEqual([false, false, false, false, false, "here", "other", false]);
    expect(rows.at(-1)?.twice).toBe(true);
  });

  it("ticks no row where the kind's rows open unticked; a tick or an edit of the person's still does", () => {
    const rules = { ...RULES, opensUnticked: true };
    const rows = reviewRows([row("Lisinopril", "10 mg"), row("Losartan", "50 mg")], rules);
    expect(ticks(rows)).toEqual([false, false]);
    expect(ticks(tickRow(rows, 0, rules))).toEqual([true, false]);
    expect(ticks(editRow(rows, 1, "strength", "25 mg", rules))).toEqual([false, true]);
  });

  it("keeps what is typed, cut by the caller, settles its field, and ticks the row it set right", () => {
    const opened = reviewRows(
      [row("Metformin", undefined, { reading: { values: { name: "Metformin" }, unsure: ["strength"] } })],
      RULES,
    );
    const rows = editRow(opened, 0, "strength", "  500 mg tablets ", RULES, (_, value) => value.slice(0, 6));
    expect(rows[0]).toMatchObject({
      values: { strength: "500 mg" },
      unsure: [],
      ticked: true,
      edited: true,
    });
    expect(tickedRows(rows).map((one) => one.values.name)).toEqual(["Metformin"]);
    // A name typed into a row that had none ticks it; a stopped row is never ticked by an edit.
    const nameless = reviewRows([row(null, "5 mg"), row("Warfarin", "5 mg", { doubt: "stopped" })], RULES);
    expect(ticks(editRow(nameless, 0, "name", "Metformin", RULES))).toEqual([true, false]);
    expect(ticks(editRow(nameless, 1, "strength", "2 mg", RULES))).toEqual([false, false]);
    // A row the page leaves in doubt stays unticked when one of its fields is edited: the others are unseen.
    const doubted = reviewRows([row("Losartan", "50 mg", { doubt: "unsure" })], RULES);
    expect(ticks(editRow(doubted, 0, "directions", "Take 1 tablet daily", RULES))).toEqual([false]);
  });

  it("unticks a row an edit leaves without a name, in the group, or a twin, and never ticks a nameless one", () => {
    const opened = reviewRows(
      [row("Lisinopril", "10 mg"), row("Losartan", "50 mg"), row(null, "5 mg")],
      RULES,
    );
    expect(ticks(opened)).toEqual([true, true, false]);
    expect(ticks(editRow(opened, 0, "name", "", RULES))).toEqual([false, true, false]);
    expect(ticks(editRow(opened, 0, "name", "Aspirin", RULES))).toEqual([false, true, false]);
    const twin = editRow(editRow(opened, 1, "name", "Lisinopril", RULES), 1, "strength", "10 mg", RULES);
    expect(twin.map((one) => [one.ticked, one.twice])).toEqual([
      [true, false],
      [false, true],
      [false, false],
    ]);
    expect(ticks(tickRow(opened, 2, RULES))).toEqual([true, true, false]);
  });

  it("leaves a row the person unticked as they left it, whatever is typed into it after", () => {
    const opened = reviewRows([row("Lisinopril", "10 mg"), row("Losartan", "50 mg")], RULES);
    const unticked = tickRow(opened, 0, RULES);
    expect(ticks(editRow(unticked, 0, "strength", "20 mg", RULES))).toEqual([false, true]);
  });
});
