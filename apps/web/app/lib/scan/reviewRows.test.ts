import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRow, ReviewRules } from "./reviewRows";
import { takeBackAll } from "~/components/scan/ScanReview";

import { describe, expect, it } from "vitest";
import {
  apartOpen,
  asksLook,
  doneRow,
  editRow,
  leaveRow,
  lookOrder,
  reviewRows,
  rowsOver,
  sayRight,
  settleAll,
  settleRow,
  settleUpdates,
  standUpdate,
  tickAllOf,
  tickedRows,
  tickNew,
  tickUpdate,
  updateHeldBy,
  tickRow,
  weighAgain,
  tickRows,
} from "./reviewRows";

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

describe("rowsOver", () => {
  it("marks a twin made by a later page's value and takes its tick, whichever row the value went into", () => {
    const found = [row("Senna", "8.6 mg"), row("Senna", "8.6 mg"), row("Zinc", "50 mg")];
    // Both stood ticked when the first had no strength yet.
    const stood = reviewRows([row("Senna"), row("Senna", "8.6 mg")], RULES).map((one) => ({
      ...one,
      own: true as const,
    }));
    const filled = [{ ...stood[0]!, values: found[0]!.reading.values }, stood[1]!];
    const rows = rowsOver(found, filled, RULES);
    expect(rows.map(({ twice }) => twice)).toEqual([false, true, false]);
    expect(ticks(rows)).toEqual([true, false, true]);
  });

  it("frees a row that is a twin no more, and leaves a twin the person ticked as it stands", () => {
    const opened = reviewRows([row("Senna", "8.6 mg"), row("Senna", "8.6 mg")], RULES);
    const freed = [{ ...opened[0]!, values: { name: "Senna", strength: "15 mg" } }, opened[1]!];
    const found = [row("Senna", "15 mg"), row("Senna", "8.6 mg")];
    expect(rowsOver(found, freed, RULES)[1]).toMatchObject({ twice: false, ticked: true });
    const both = tickRow(opened, 1, RULES);
    expect(rowsOver([row("Senna", "8.6 mg"), row("Senna", "8.6 mg")], both, RULES)).toEqual(both);
  });

  it("leaves the tick of a twin whose other row the person turned down, or neither would be saved", () => {
    const found = [row("Senna", "8.6 mg"), row("Senna", "8.6 mg"), row("Senna", "8.6 mg")];
    const opened = reviewRows([row("Senna"), row("Senna", "8.6 mg")], RULES);
    for (const down of [tickRow(opened, 0, RULES), leaveRow(opened, 0, true)]) {
      const filled = [{ ...down[0]!, values: found[0]!.reading.values }, down[1]!];
      // One new on a later page is a second of the row that stands.
      const rows = rowsOver(found, filled, RULES, 2);
      expect(rows.map(({ twice }) => twice)).toEqual([false, true, true]);
      expect(ticks(rows)).toEqual([false, true, false]);
      // The same where the value went into the other row, which opens anew.
      const other = [{ ...down[0]!, values: found[0]!.reading.values }];
      expect(ticks(rowsOver(found.slice(0, 2), other, RULES, 2))).toEqual([false, true]);
    }
  });
});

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
    expect(ticks(editRow(doubted, 0, "strength", "25 mg", RULES))).toEqual([false]);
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

  it("weighs rows kept from an earlier look again: one added since loses its tick, the rest stay as left", () => {
    const [losartan, metformin] = reviewRows([row("Losartan", "50 mg"), row("Metformin", "500 mg")], RULES);
    const left = [{ ...losartan!, ticked: false }, metformin!];
    const since = {
      ...RULES,
      isHere: ({ name }: { name?: string }) => (name === "Metformin" ? "here" : false),
    };
    const again = weighAgain(left, since);
    expect(again.map((one) => [one.ticked, one.here])).toEqual([
      [false, false],
      [false, "here"],
    ]);
    // Undone since: it stops saying so, and the tick stays the person's to give.
    expect(weighAgain(again, RULES).map((one) => [one.ticked, one.here])).toEqual([
      [false, false],
      [false, false],
    ]);
  });

  it("leaves a row the person unticked as they left it, whatever is typed into it after", () => {
    const opened = reviewRows([row("Lisinopril", "10 mg"), row("Losartan", "50 mg")], RULES);
    const unticked = tickRow(opened, 0, RULES);
    expect(ticks(editRow(unticked, 0, "strength", "20 mg", RULES))).toEqual([false, true]);
  });
});

describe("an edit that says something of the row's other values", () => {
  it("is asked of the edited row alone: what it names is in doubt, and the tick goes", () => {
    const rules: ReviewRules<Key> = {
      ...RULES,
      edited: (values, key) => ({ values, unsure: key === "name" ? ["strength"] : [] }),
    };
    const opened = reviewRows([row("Lisinopril", "10 mg"), row("Losartan", "50 mg")], rules);
    const [edited, other] = editRow(opened, 0, "name", "Lisinopril HCT", rules);
    expect(edited).toMatchObject({ ticked: false, unsure: ["strength"], doubt: "unsure", byField: true });
    expect(other).toEqual(opened[1]);
    // Answered, the row is as it was.
    expect(editRow([edited!, other!], 0, "strength", "12.5 mg", rules)[0]).toMatchObject({
      ticked: true,
      doubt: null,
    });
  });
});

describe("a value the tick doesn't stand for", () => {
  const APART: ReviewRules<Key> = { ...RULES, apart: "strength" };
  const doubted = row("Losartan", "50 mg", {
    reading: { values: { name: "Losartan", strength: "50 mg" }, unsure: ["strength"] },
    doubt: "unsure",
    byField: true,
  });
  it("holds no tick, in doubt or not, and is open until it is said right or typed", () => {
    const opened = reviewRows([doubted, row("Warfarin", "5 mg"), row("Aspirin")], APART);
    expect(ticks(opened)).toEqual([true, true, false]);
    expect(opened.map((one) => apartOpen(one, APART))).toEqual([true, true, false]);
    expect(asksLook({ ...opened[0]!, ticked: false }, APART)).toBe(false);
    const [said, , ...rest] = sayRight(opened, [0, 2], APART);
    expect(said).toMatchObject({ said: true, unsure: [], ticked: true });
    // A row with none has nothing to say right.
    expect(rest[0]?.said).toBeUndefined();
    expect(sayRight([said!], [0], APART, false)[0]?.said).toBeUndefined();
    expect(editRow(opened, 1, "strength", "2 mg", APART)[1]).toMatchObject({ said: true, ticked: true });
    expect(editRow(opened, 1, "strength", "", APART)[1]?.said).toBeUndefined();
  });
  it("is not settled by a look at the whole row, nor by what is typed where that leaves it in doubt", () => {
    const [done] = doneRow(reviewRows([doubted], APART), 0, APART);
    expect(done).toMatchObject({ ticked: true, unsure: ["strength"] });
    expect(done?.said).toBeUndefined();
    const near: ReviewRules<Key> = { ...APART, edited: (values) => ({ values, unsure: ["strength"] }) };
    const [typed] = editRow(reviewRows([doubted], near), 0, "strength", "25 mg", near);
    expect(typed).toMatchObject({ ticked: true, unsure: ["strength"] });
    expect(typed?.said).toBeUndefined();
  });
  it("leaves a row with lines of its own in doubt unticked", () => {
    const [held] = reviewRows([{ ...doubted, byField: undefined }], APART);
    expect(held?.ticked).toBe(false);
    expect(asksLook(held!, APART)).toBe(true);
  });
});

describe("Tick all", () => {
  const PAGE = [
    row("Lisinopril", "10 mg"),
    row("Losartan", "50 mg"),
    row("Warfarin", "5 mg", { doubt: "stopped" }),
    row("Metformin", "500 mg", { reading: { values: { name: "Metformin" }, unsure: ["strength"] } }),
    row("Atorvastatin", "20 mg"),
    row(null, "5 mg"),
    row("Aspirin", "81 mg"),
    row("Sertraline", "50 mg"),
    row("Omeprazole", "20 mg"),
  ];
  const blank = (page = PAGE) => reviewRows(page, RULES).map((one) => ({ ...one, ticked: false }));

  it("ticks every clear row, leaves out the unsure, the stopped, the nameless and what is here, and says how many", () => {
    const rows = blank();
    const all = tickAllOf(rows, RULES);
    expect(all).toEqual({ ids: [0, 1, 4, 7, 8], look: 4 });
    const done = tickRows(rows, all!.ids, true);
    expect(ticks(done)).toEqual([true, true, false, false, true, false, false, true, true]);
    // Nothing more to tick; and unticking them leaves a row ticked by hand as it is.
    expect(tickAllOf(done, RULES)).toBeNull();
    // Unticked together, they are unticked as by hand: an edit ticks none of them back.
    const off = tickRows(done, all!.ids, false);
    expect(off[0]).toMatchObject({ ticked: false, unticked: true });
    expect(editRow(off, 0, "strength", "20 mg", RULES)[0]?.ticked).toBe(false);
    const byHand = tickRow(done, 2, RULES);
    expect(ticks(tickRows(byHand, all!.ids, false))).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("ticks a row the person unticked, and is not there for fewer than five rows to tick", () => {
    const rows = tickRow(tickRow(blank(), 0, RULES), 0, RULES);
    expect(rows[0]).toMatchObject({ ticked: false, unticked: true });
    expect(tickAllOf(rows, RULES)?.ids).toContain(0);
    expect(tickAllOf(tickRow(blank(), 0, RULES), RULES)).toBeNull();
    expect(tickAllOf(blank(PAGE.slice(0, 6)), RULES)).toBeNull();
  });
});

describe("a value in doubt, answered", () => {
  const doubted = (more: Partial<ScanRow<Key>> = {}) =>
    reviewRows(
      [
        row("Sodium", "139", {
          reading: { values: { name: "Sodium", strength: "139" }, unsure: ["name", "strength"] },
          doubt: "unsure",
          ...more,
        }),
      ],
      RULES,
    );

  it("ticks the row once the last of its named values is taken as read or typed, where the doubt was all theirs", () => {
    const one = settleRow(doubted({ byField: true }), 0, "name", RULES);
    expect(one[0]).toMatchObject({ ticked: false, unsure: ["strength"], doubt: "unsure" });
    expect(settleRow(one, 0, "strength", RULES)[0]).toMatchObject({ ticked: true, unsure: [], doubt: null });
    expect(editRow(one, 0, "strength", "140", RULES)[0]).toMatchObject({ ticked: true, doubt: null });
  });

  it("leaves a row unticked whose lines hold a doubt no value names, and one from a list of past results", () => {
    const whole = settleRow(settleRow(doubted(), 0, "name", RULES), 0, "strength", RULES);
    expect(whole[0]).toMatchObject({ ticked: false, unsure: [], doubt: "unsure" });
    const past = settleRow(settleRow(doubted({ doubt: "past" }), 0, "name", RULES), 0, "strength", RULES);
    expect(past[0]).toMatchObject({ ticked: false, doubt: "past" });
    // A heading's take-all is there from fewer rows than a page's, and never takes a past result.
    expect(tickAllOf(past, RULES, 1)).toBeNull();
    expect(
      tickAllOf(
        reviewRows([row("Sodium", "139")], RULES).map((one) => ({ ...one, ticked: false })),
        RULES,
        1,
      ),
    ).toEqual({
      ids: [0],
      look: 0,
    });
  });
});

describe("the order of looking", () => {
  it("is what opens ticked, then what opens unticked: first the rows with no doubt of their own, then the others", () => {
    const opened = reviewRows(
      [
        row(null, "25 mg"),
        row("Lisinopril", "10 mg"),
        row("Sodium", "139", { doubt: "past" }),
        row("Warfarin", "5 mg", { doubt: "stopped" }),
        row("Losartan", "50 mg"),
        row("Aspirin", "81 mg"),
        row("Potassium", "4.1", { doubt: "past" }),
        row("Lisinopril", "10 mg"),
      ],
      RULES,
    );
    // A row from a list of past results, and one unticked at an earlier look, have nothing of their own against them.
    expect(lookOrder(tickRows(opened, [4], false), RULES)).toEqual({
      ticked: [1],
      plain: [2, 4, 6],
      doubted: [0, 3, 5, 7],
    });
  });
});

describe("Done on an opened row", () => {
  const opened = () =>
    reviewRows(
      [
        row("Losartan", "50 mg", { doubt: "unsure" }),
        row("Warfarin", "5 mg", { doubt: "stopped" }),
        row("Aspirin", "81 mg"),
        row(null, "25 mg"),
        row("Sodium", "139", { doubt: "past" }),
      ],
      RULES,
    );

  it("settles what was doubted in the reading, says it was checked, and ticks a named row not in the group", () => {
    const rows = opened();
    expect(rows.map((one) => asksLook(one, RULES))).toEqual([true, false, false, true, false]);
    expect(doneRow(rows, 0, RULES)[0]).toMatchObject({ ticked: true, doubt: null, checked: true });
    expect(asksLook(doneRow(rows, 0, RULES)[0]!, RULES)).toBe(false);
    // What the page says of a row stays, and it is ticked as the person's own choice.
    expect(doneRow(rows, 1, RULES)[1]).toMatchObject({ ticked: true, doubt: "stopped" });
    expect(doneRow(rows, 4, RULES)[4]).toMatchObject({ ticked: true, doubt: "past" });
  });

  it("leaves one unticked that lacks what its tick needs, ticked before or not, and ticks it once it has it", () => {
    const rules: ReviewRules<Key> = { ...RULES, lacks: ({ strength }) => !strength };
    const theirs = (strength?: string): ScanRow<Key> => ({
      reading: { values: { name: "Lisinopril", ...(strength && { strength }) }, unsure: [] },
      source: "Lisinopril",
      doubt: "choice",
    });
    const [row] = reviewRows([theirs()], rules);
    expect(row).toMatchObject({ ticked: false });
    expect(asksLook(row!, rules)).toBe(false);
    for (const ticked of [false, true])
      expect(doneRow([{ ...row!, ticked }], 0, rules)[0]).toMatchObject({ ticked: false });
    expect(doneRow(reviewRows([theirs("10 mg")], rules), 0, rules)[0]).toMatchObject({ ticked: true });
  });

  it("ticks neither a row the group already has nor one with no name", () => {
    const rows = opened();
    expect(doneRow(rows, 2, RULES)[2]).toMatchObject({ ticked: false, here: "here", checked: true });
    expect(doneRow(rows, 3, RULES)[3]).toMatchObject({ ticked: false });
  });
});

describe("one thing said for the whole page", () => {
  // The page's day stands in for it here as the strength: the rows in doubt by it take what is said.
  /** In doubt by its strength; `named`: by that alone, else its lines hold another doubt too. */
  const asked = (name: string, named = true): ScanRow<Key> => ({
    reading: { values: { name }, unsure: ["strength"] },
    source: name,
    doubt: "unsure",
    ...(named && { byField: true as const }),
  });

  it("taken back, its rows wait for the value again, unticked, with all else the person did to them kept", () => {
    const opened = reviewRows([asked("Metformin"), asked("Losartan"), asked("Warfarin", false)], RULES);
    const ids = new Set(opened.map((one) => one.id));
    const typed = editRow(settleAll(opened, ids, "strength", "81 mg", RULES), 1, "name", "Lisinopril", RULES);
    const back = takeBackAll(typed, ids, "strength", RULES);
    expect(
      back.map((one) => [one.values.name, one.values.strength, one.ticked, one.unsure, one.doubt]),
    ).toEqual([
      ["Metformin", undefined, false, ["strength"], "unsure"],
      ["Lisinopril", undefined, false, ["strength"], "unsure"],
      ["Warfarin", undefined, false, ["strength"], "unsure"],
    ]);
    // Said again, they tick as they did.
    expect(ticks(settleAll(back, ids, "strength", "81 mg", RULES))).toEqual([true, true, false]);
  });

  it("taken back to what the page has, its rows are weighed by the whole page, and a tick given by hand stays", () => {
    // In the group only while the whole page has one strength, as a report's results are its entry's.
    const rules: ReviewRules<Key> = {
      ...RULES,
      isHere: ({ name }, page) =>
        name === "Metformin" && new Set(page.map(({ values }) => values.strength)).size < 2 ? "here" : false,
    };
    const read = (name: string, strength: string, unsure: Key[], doubt?: ScanRow<Key>["doubt"]) => ({
      reading: { values: { name, strength }, unsure },
      source: name,
      ...(doubt && { doubt }),
      ...(unsure.length && { byField: true as const }),
    });
    const opened = reviewRows<Key>(
      [
        read("Metformin", "81 mg", ["strength"], "unsure"),
        read("Losartan", "50 mg", []),
        read("Warfarin", "81 mg", ["strength"], "past"),
      ],
      rules,
    );
    expect(opened.map(({ here }) => here)).toEqual([false, false, false]);
    const ids = new Set([0, 2]);
    // Said as the other row's: one strength on the page, so the first is here.
    const said = settleAll(opened, ids, "strength", "50 mg", rules).map((one) =>
      one.id === 2 ? { ...one, ticked: true } : one,
    );
    expect(said[0]?.here).toBe("here");
    const back = takeBackAll(said, ids, "strength", rules, "81 mg");
    expect(back.map(({ values, here, ticked, unsure }) => [values.strength, here, ticked, unsure])).toEqual([
      ["81 mg", false, false, ["strength"]],
      ["50 mg", false, true, []],
      ["81 mg", false, true, ["strength"]],
    ]);
    expect(ticks(settleAll(back, ids, "strength", "20 mg", rules))).toEqual([true, true, true]);
  });

  it("gives its value to the rows it is said for, ticks those with nothing else against them, and weighs each again: in the group now, a twin now", () => {
    const opened = reviewRows(
      [asked("Metformin"), asked("Aspirin"), asked("Losartan"), asked("Losartan"), asked("Warfarin", false)],
      RULES,
    );
    expect(ticks(opened)).toEqual([false, false, false, false, false]);
    const ids = new Set(opened.map((one) => one.id));
    const said = settleAll(opened, ids, "strength", "81 mg", RULES);
    expect(said.map((one) => one.values.strength)).toEqual(["81 mg", "81 mg", "81 mg", "81 mg", "81 mg"]);
    // Aspirin 81 mg is the group's already; the second Losartan is a twin; Warfarin's lines hold another doubt.
    expect(said.map((one) => [one.ticked, one.here, one.twice])).toEqual([
      [true, false, false],
      [false, "here", false],
      [true, false, false],
      [false, false, true],
      [false, false, false],
    ]);
    // Said again with another value, the same rows take it: Aspirin is the group's no more as it stands.
    const again = settleAll(said, ids, "strength", "100 mg", RULES);
    expect(again.map((one) => [one.values.strength, one.here])).toEqual([
      ["100 mg", false],
      ["100 mg", "other"],
      ["100 mg", false],
      ["100 mg", false],
      ["100 mg", false],
    ]);
  });

  it("leaves a row it isn't said for as it is, and never ticks one the person unticked", () => {
    const opened = reviewRows([asked("Metformin"), row("Losartan", "50 mg")], RULES);
    const unticked = tickRow(opened, 0, RULES).map((one) =>
      one.id === 0 ? { ...one, ticked: false, unticked: true } : one,
    );
    const said = settleAll(unticked, new Set([0]), "strength", "81 mg", RULES);
    expect(said.map((one) => [one.values.strength, one.ticked])).toEqual([
      ["81 mg", false],
      ["50 mg", true],
    ]);
  });
});

describe("a value said for some rows", () => {
  it("makes a row it isn't said for a twin, when a row over it now holds the same: it loses its tick", () => {
    const opened = reviewRows(
      [
        {
          reading: { values: { name: "Losartan" }, unsure: ["strength"] },
          source: "Losartan",
          doubt: "unsure",
          byField: true,
        },
        row("Metformin", "10 mg"),
        row("Losartan", "81 mg"),
      ],
      RULES,
    );
    expect(ticks(opened)).toEqual([false, true, true]);
    const said = settleAll(opened, new Set([0]), "strength", "81 mg", RULES);
    expect(said.map((one) => [one.ticked, one.twice])).toEqual([
      [true, false],
      [true, false],
      [false, true],
    ]);
  });
});

describe("a value said over a twin of a row the person turned down", () => {
  /** Losartan, whose strength waits to be said, turned down; then Losartan 81 mg, standing. */
  const opened = () =>
    leaveRow(
      reviewRows(
        [
          row("Losartan", undefined, {
            reading: { values: { name: "Losartan" }, unsure: ["strength"] },
            doubt: "unsure",
            byField: true,
          }),
          row("Losartan", "81 mg"),
        ],
        RULES,
      ),
      0,
      true,
    );
  const say = (rows: ReviewRow<Key>[], id: number, value: string, before?: number) =>
    settleAll(rows, new Set([id]), "strength", value, RULES, before);

  it("leaves that twin's tick, whichever of the two it is said for, or neither would be saved", () => {
    const said = say(opened(), 0, "81 mg");
    expect(said.map((one) => [one.ticked, one.twice])).toEqual([
      [false, false],
      [true, true],
    ]);
    expect(ticks(say(say(opened(), 1, "50 mg"), 0, "50 mg"))).toEqual([false, true]);
    // Wanted after all, the first is saved and the second is its twin.
    const wanted = said.map((one) => (one.id ? one : { ...one, left: undefined, unticked: undefined }));
    expect(ticks(say(wanted, 0, "81 mg"))).toEqual([true, false]);
  });

  it("leaves the person's own tick on that twin, though it was stopped", () => {
    const [down] = opened();
    const [stopped] = reviewRows([row("Losartan", "81 mg", { doubt: "stopped" })], RULES);
    const theirs = tickRow([{ ...stopped!, id: 1 }], 1, RULES);
    expect(ticks(say([down!, ...theirs], 0, "81 mg"))).toEqual([false, true]);
  });

  it("leaves the person's own tick on that twin, though the group has it under another entry", () => {
    const [down] = opened();
    const waits = { ...down!, values: { name: "Aspirin" } };
    const [other] = reviewRows([row("Aspirin", "50 mg")], RULES);
    const theirs = tickRow([{ ...other!, id: 1 }], 1, RULES);
    expect(theirs[0]).toMatchObject({ ticked: true, here: "other" });
    expect(ticks(say([waits, ...theirs], 0, "50 mg"))).toEqual([false, true]);
  });

  it("taken back, leaves the person's own tick on that twin, stopped or over another entry of the group's", () => {
    const [down] = opened();
    for (const theirs of [row("Losartan", "81 mg", { doubt: "stopped" }), row("Aspirin", "50 mg")]) {
      const { name, strength } = theirs.reading.values;
      const [one] = reviewRows([theirs], RULES);
      const rows = [{ ...down!, values: { name: name! } }, ...tickRow([{ ...one!, id: 1 }], 1, RULES)];
      const said = say(rows, 0, strength!);
      expect(said.map(({ ticked, twice }) => [ticked, twice])).toEqual([
        [false, false],
        [true, true],
      ]);
      const back = takeBackAll(said, new Set([0]), "strength", RULES);
      expect(back[1]).toMatchObject({ ticked: true, twice: false });
    }
  });

  it("taken back to what makes another row that entry too, leaves one of the two ticked", () => {
    const [down] = reviewRows([row("Losartan", "81 mg")], RULES);
    const [stopped] = reviewRows([row("Losartan", "50 mg", { doubt: "stopped" })], RULES);
    const [twin] = reviewRows([row("Losartan", "81 mg")], RULES);
    const rows = [
      ...leaveRow([down!], 0, true),
      ...tickRow([{ ...stopped!, id: 1 }], 1, RULES),
      { ...twin!, id: 2, twice: true },
    ];
    expect(ticks(rows)).toEqual([false, true, true]);
    expect(ticks(takeBackAll(rows, new Set([1]), "strength", RULES, "81 mg"))).toEqual([false, true, false]);
  });

  it("gives it back too where the value was said for that twin itself, once or again", () => {
    const [down, one, other] = reviewRows(
      [row("Losartan", "81 mg"), row("Losartan", "50 mg"), row("Losartan", "30 mg")],
      RULES,
    );
    const rows = [...leaveRow([down!], 0, true), one!, other!];
    const lost = say(say(rows, 1, "81 mg"), 2, "81 mg");
    expect(ticks(lost)).toEqual([false, true, false]);
    for (const again of [lost, say(lost, 2, "81 mg")])
      expect(ticks(say(again, 1, "50 mg"))).toEqual([false, true, true]);
  });

  it("ticks one said while an earlier row was that entry, once that row is another", () => {
    const [waiting] = opened();
    const open = { ...waiting!, left: undefined, unticked: undefined };
    const down = leaveRow(reviewRows([row("Losartan", "81 mg")], RULES), 0, true);
    const both = say(say([...down, { ...open, id: 1 }, { ...open, id: 2 }], 1, "81 mg"), 2, "81 mg");
    expect(ticks(both)).toEqual([false, true, false]);
    expect(ticks(say(both, 1, "50 mg"))).toEqual([false, true, true]);
    // Turned down meanwhile, it stays so.
    expect(ticks(say(leaveRow(both, 2, true), 1, "50 mg"))).toEqual([false, true, false]);
  });

  it("gives the app's tick back to that twin once the row it went to is another entry again", () => {
    const [down, same, twin] = reviewRows(
      [row("Losartan", "81 mg"), row("Losartan", "50 mg"), row("Losartan", "81 mg")],
      RULES,
    );
    const rows = [...leaveRow([down!], 0, true), same!, { ...twin!, ticked: true }];
    const [lostBack, lostSaid] = [
      takeBackAll(rows, new Set([1]), "strength", RULES, "81 mg"),
      say(rows, 1, "81 mg"),
    ];
    for (const lost of [lostBack, lostSaid]) {
      expect(lost[2]).toMatchObject({ ticked: false, twice: true });
      expect(ticks(say(lost, 1, "50 mg"))).toEqual([false, true, true]);
      expect(takeBackAll(lost, new Set([1]), "strength", RULES, "50 mg")[2]).toMatchObject({ ticked: true });
      // The person's own untick of it stands.
      const off = lost.map((one) => (one.id === 2 ? { ...one, unticked: true } : one));
      expect(say(off, 1, "50 mg")[2]).toMatchObject({ ticked: false });
    }
  });

  it("taken back from that twin itself, its tick waits with it, and comes back with the value", () => {
    const down = leaveRow(reviewRows([row("Losartan", "81 mg")], RULES), 0, true);
    const waits = { ...opened()[0]!, id: 1, left: undefined, unticked: undefined };
    const said = say([...down, waits], 1, "81 mg", 2);
    // Back to what the page has, which is the same: a twin all the while.
    for (const read of [undefined, "81 mg"]) {
      const back = takeBackAll(said, new Set([1]), "strength", RULES, read);
      expect(ticks(back)).toEqual([false, false]);
      expect(ticks(say(back, 1, "81 mg", 2))).toEqual([false, true]);
    }
  });

  it("ticks one that opens anew as it is said, but none new on a later page, nor one that was a twin already", () => {
    const down = leaveRow(reviewRows([row("Losartan", "81 mg")], RULES), 0, true);
    const waits = { ...opened()[0]!, id: 1, left: undefined, unticked: undefined };
    expect(ticks(say([...down, waits], 1, "81 mg", 2))).toEqual([false, true]);
    const late = say([...down, waits], 1, "81 mg", 1);
    expect(ticks(late)).toEqual([false, false]);
    expect(ticks(say(late, 1, "81 mg"))).toEqual([false, false]);
  });
});

describe("a twin's mark", () => {
  it("is worked out afresh each time a value is said: it clears when the value changes again, and the row ticks again", () => {
    const opened = reviewRows(
      [
        {
          reading: { values: { name: "Losartan" }, unsure: ["strength"] },
          source: "Losartan",
          doubt: "unsure",
          byField: true,
        },
        row("Losartan", "81 mg"),
      ],
      RULES,
    );
    const said = settleAll(opened, new Set([0]), "strength", "81 mg", RULES);
    expect(said.map((one) => [one.ticked, one.twice])).toEqual([
      [true, false],
      [false, true],
    ]);
    const again = settleAll(said, new Set([0]), "strength", "50 mg", RULES);
    expect(again.map((one) => [one.ticked, one.twice])).toEqual([
      [true, false],
      [true, false],
    ]);
    // A row the person unticked themselves stays unticked when it stops being a twin.
    const off = said.map((one) => (one.id === 1 ? { ...one, unticked: true } : one));
    expect(settleAll(off, new Set([0]), "strength", "50 mg", RULES).map((one) => one.ticked)).toEqual([
      true,
      false,
    ]);
  });
});

describe("a doubt only an answer settles", () => {
  it("outlives Done: the row keeps it and stays unticked until the value is answered", () => {
    const rules: ReviewRules<Key> = {
      ...RULES,
      holds: (key, values) => key === "strength" && values.strength === "250.000",
    };
    const opened = reviewRows(
      [
        {
          reading: { values: { name: "Metformin", strength: "250.000" }, unsure: ["strength"] },
          source: "",
          doubt: "unsure",
          byField: true,
        },
      ],
      rules,
    );
    const done = doneRow(opened, 0, rules);
    expect(done[0]).toMatchObject({ unsure: ["strength"], doubt: "unsure", ticked: false, checked: true });
    // Answered (typed, or one of its readings picked), it is a value like any other.
    const answered = editRow(done, 0, "strength", "250", rules);
    expect(answered[0]).toMatchObject({ unsure: [], doubt: null, ticked: true });
  });
});

describe("a row the group has, ticked as an update or as a new one", () => {
  // Aspirin 81 mg is in the group; a row of another strength would change it.
  const said = (one: { values: Partial<Record<Key, string>> }) =>
    one.values.name === "Aspirin" && one.values.strength !== "81 mg"
      ? `81 mg → ${one.values.strength}`
      : null;
  const SEEN = "81 mg → 325 mg";
  const WRITES: Key[] = ["strength"];
  const opened = () => reviewRows([row("Aspirin", "325 mg"), row("Lisinopril", "10 mg")], RULES);

  it("is ticked only by the person's own tick, which says what it means; Tick all never takes it", () => {
    const rows = opened();
    expect(rows[0]).toMatchObject({ ticked: false, here: "other" });
    expect(tickAllOf(rows, RULES, 1)).toBeNull();
    const asUpdate = tickUpdate(rows, 0, RULES, WRITES, SEEN);
    expect(asUpdate[0]).toMatchObject({ ticked: true, own: true, as: "update" });
    // The tick again takes it off; "Add as a new one" ticks it as an addition.
    expect(tickUpdate(asUpdate, 0, RULES, WRITES, SEEN)[0]).toMatchObject({ ticked: false, unticked: true });
    expect(tickUpdate(asUpdate, 0, RULES, WRITES, SEEN)[0]).not.toHaveProperty("as");
    expect(tickNew(asUpdate, 0, RULES, "aspirin")[0]).toMatchObject({ ticked: true, own: true, as: "new" });
  });

  it("isn't ticked as an update while a value it would write, or its lines, are in doubt", () => {
    const unsure = reviewRows(
      [
        row("Aspirin", "325 mg", {
          reading: { values: { name: "Aspirin", strength: "325 mg" }, unsure: ["strength"] },
        }),
      ],
      RULES,
    );
    expect(updateHeldBy(unsure[0]!, RULES, WRITES)).toBe("strength");
    expect(tickUpdate(unsure, 0, RULES, WRITES, SEEN)[0]?.ticked).toBe(false);
    // Looked at (Done), nothing holds it: Done itself never ticks a row the group has.
    const looked = doneRow(unsure, 0, RULES);
    expect(looked[0]?.ticked).toBe(false);
    expect(updateHeldBy(looked[0]!, RULES, WRITES)).toBeNull();
    expect(tickUpdate(looked, 0, RULES, WRITES, SEEN)[0]).toMatchObject({ ticked: true, as: "update" });

    const lines = reviewRows([row("Aspirin", "325 mg", { doubt: "unsure" })], RULES);
    expect(updateHeldBy(lines[0]!, RULES, WRITES)).toBe("lines");
    // A value in doubt that it wouldn't write holds nothing; its name in doubt always does.
    expect(updateHeldBy(unsure[0]!, RULES, [])).toBeNull();
    const name = reviewRows(
      [
        row("Aspirin", "325 mg", {
          reading: { values: { name: "Aspirin", strength: "325 mg" }, unsure: ["name"] },
        }),
      ],
      RULES,
    );
    expect(updateHeldBy(name[0]!, RULES, WRITES)).toBe("name");
    // A value that says which entry it is, in doubt, holds it as one it would write does; so does one the
    // entry has and the row lacks, until the row is looked at.
    expect(updateHeldBy(unsure[0]!, RULES, WRITES)).toBe("strength");
    const bare = reviewRows(
      [{ reading: { values: { name: "Aspirin" }, unsure: [] }, source: "Aspirin" }],
      RULES,
    );
    expect(updateHeldBy(bare[0]!, RULES, [], WRITES)).toBe("strength");
    expect(tickUpdate(bare, 0, RULES, [], SEEN, WRITES)[0]?.ticked).toBe(false);
    expect(updateHeldBy(doneRow(bare, 0, RULES)[0]!, RULES, [], WRITES)).toBeNull();
    // A page in doubt holds it until the person has looked at the row.
    const page = reviewRows([row("Aspirin", "325 mg", { doubt: "page" })], RULES);
    expect(updateHeldBy(page[0]!, RULES, WRITES)).toBe("page");
    expect(tickUpdate(page, 0, RULES, WRITES, SEEN)[0]?.ticked).toBe(false);
    expect(updateHeldBy(doneRow(page, 0, RULES)[0]!, RULES, WRITES)).toBeNull();
  });

  it("loses its tick when an edit, or what the group has since, leaves it no update: never an addition instead", () => {
    const ticked = tickUpdate(opened(), 0, RULES, WRITES, SEEN);
    expect(settleUpdates(ticked, said)).toBe(ticked);
    // Typed to the strength the group has: nothing to update.
    const same = settleUpdates(editRow(ticked, 0, "strength", "81 mg", RULES), said);
    expect(same[0]).toMatchObject({ ticked: false, here: "here" });
    expect(same[0]).not.toHaveProperty("as");
    // Typed to another strength again: another update than the one ticked, so the tick is given anew.
    const other = settleUpdates(editRow(ticked, 0, "strength", "500 mg", RULES), said);
    expect(other[0]?.ticked).toBe(false);
    expect(other[0]).not.toHaveProperty("as");
    expect(other[0]).not.toHaveProperty("seen");
    // Back from "Add as a new one": it stands as an update again, unticked.
    expect(standUpdate(tickNew(opened(), 0, RULES, "aspirin"), 0)[0]).toMatchObject({ ticked: false });
    expect(standUpdate(tickNew(opened(), 0, RULES, "aspirin"), 0)[0]).not.toHaveProperty("as");
    // Ticked to be added while it was no update, and an update now: that tick was never for an update.
    const added = tickRow(opened(), 0, RULES);
    expect(added[0]).toMatchObject({ ticked: true });
    expect(settleUpdates(added, () => null)).toBe(added);
    expect(settleUpdates(added, said)[0]).toMatchObject({ ticked: false });
    expect(settleUpdates(added, () => "")[0]).toMatchObject({ ticked: false });
    // Held again after its tick (a page's doubt brought back by an Undo): the tick is given anew.
    expect(settleUpdates(ticked, said, () => true)[0]).toMatchObject({ ticked: false });
    expect(
      settleUpdates(
        added,
        () => null,
        () => true,
      ),
    ).toBe(added);
    // Renamed to a medicine the group hasn't: an edit ticks such a row, but not one that was an update.
    const renamed = settleUpdates(editRow(ticked, 0, "name", "Warfarin", RULES), said);
    expect(renamed[0]).toMatchObject({ ticked: false, here: false });
    // Kept from an earlier look, its update gone meanwhile: it opens unticked. One ticked as new stays.
    expect(settleUpdates(weighAgain(ticked, RULES), () => null)[0]?.ticked).toBe(false);
    const asNew = tickNew(opened(), 0, RULES, "aspirin");
    const beside = (id: string | null) =>
      settleUpdates(
        weighAgain(asNew, RULES),
        () => null,
        () => false,
        () => id,
      )[0];
    expect(beside("aspirin")).toMatchObject({ ticked: true, as: "new" });
    // Taken as new beside one entry, and now a row of another: that choice was never made.
    expect(beside("metformin")).toMatchObject({ ticked: false });
    expect(beside("metformin")).not.toHaveProperty("as");
    expect(beside(null)).toMatchObject({ ticked: false });
  });
});
