import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRules } from "./reviewRows";

import { expect, test } from "vitest";
import {
  answerHeading,
  asideLines,
  headingAnswer,
  headingsOf,
  heldForOrder,
  heldLines,
  unwaveAside,
  waveAside,
  wavedIn,
} from "./asideRows";
import { doneRow, editRow, holdsOf, reviewRows, tickAllOf, tickRow } from "./reviewRows";

type Key = "name" | "size";
const ASIDE = { kind: "aside", lines: ["Bring this page to every visit"] } as const;
const row = (name: string, more: Partial<ScanRow<Key>> = {}): ScanRow<Key> => ({
  reading: { values: { name, size: "small" }, unsure: [] },
  source: `${name} as printed`,
  ...more,
});
const RULES: ReviewRules<Key> = {
  name: "name",
  isHere: ({ name }) => (name === "Delta" ? "here" : false),
  same: ({ name }) => name ?? "",
};
const FOUND = [
  row("Alpha", { doubt: "page", why: ASIDE }),
  row("Bravo", { doubt: "stopped" }),
  row("Charlie", { doubt: "unsure" }),
  row("Delta", { doubt: "page", why: ASIDE }),
  row("Echo", { doubt: "page", why: ASIDE }),
];
const ticked = (rows: readonly { ticked: boolean }[]) => rows.map((one) => one.ticked);

test("an aside's rows open unticked, and its lines are said once, word for word", () => {
  const rows = reviewRows(FOUND, RULES);
  expect(ticked(rows)).toEqual([false, false, false, false, false]);
  expect(asideLines(FOUND, rows)).toEqual(["Bring this page to every visit"]);
});

test("waved off, the rows with nothing else against them tick: never a stopped one, one in doubt, one here", () => {
  const { rows } = waveAside(FOUND, reviewRows(FOUND, RULES), RULES);
  expect(ticked(rows)).toEqual([true, false, false, false, true]);
  expect(rows.map((one) => one.doubt)).toEqual([null, "stopped", "unsure", null, null]);
  expect(asideLines(FOUND, rows)).toEqual([]);
});

test("a row the person unticked stays so, and one they ticked themselves stays ticked", () => {
  const opened = reviewRows(FOUND, RULES);
  const byHand = tickRow(tickRow(tickRow(opened, 0, RULES), 0, RULES), 4, RULES);
  expect(ticked(waveAside(FOUND, byHand, RULES).rows)).toEqual([false, false, false, false, true]);
});

test("a page told of a state, or a line with a word of change, is nobody's to wave off", () => {
  const told = [
    row("Alpha", { doubt: "page", why: { kind: "state", lines: ["Stopped in March"] } }),
    row("Bravo", { doubt: "page", why: { kind: "unread", lines: ["The top one she gave up"] } }),
    row("Charlie", { doubt: "page" }),
  ];
  const rows = reviewRows(told, RULES);
  expect(asideLines(told, rows)).toEqual([]);
  expect(waveAside(told, rows, RULES)).toEqual({ rows, waved: null });
});

test("a row edited before the tap keeps its edit, and ticks with the rest", () => {
  const rows = editRow(reviewRows(FOUND, RULES), 0, "size", "large", RULES);
  const waved = waveAside(FOUND, rows, RULES).rows;
  expect(waved[0]).toMatchObject({ values: { name: "Alpha", size: "large" }, ticked: true, doubt: null });
});

test("undone, the rows wait on the aside again, and only the rows the tap ticked lose their tick", () => {
  const opened = tickRow(reviewRows(FOUND, RULES), 4, RULES);
  const { rows, waved } = waveAside(FOUND, opened, RULES);
  expect(ticked(rows)).toEqual([true, false, false, false, true]);
  // An edit made since stays, and so does the tick the person gave themselves.
  const undone = unwaveAside(editRow(rows, 3, "size", "large", RULES), waved!);
  expect(ticked(undone)).toEqual([false, false, false, false, true]);
  expect(undone.map((one) => one.doubt)).toEqual(["page", "stopped", "unsure", "page", "page"]);
  expect(undone[3]?.values.size).toBe("large");
  expect(asideLines(FOUND, undone)).toEqual(["Bring this page to every visit"]);
});

test("lines that hold a page for good are said once each, by their kind, and are no aside", () => {
  const state = { kind: "state", lines: ["Stopped in March"] } as const;
  const unread = { kind: "unread", lines: ["The little white ones he gave up"] } as const;
  const held = [
    row("Alpha", { doubt: "page", why: state }),
    row("Bravo", { doubt: "page", why: state }),
    row("Charlie", { doubt: "page", why: unread }),
  ];
  expect(heldLines(held, "state")).toEqual(["Stopped in March"]);
  expect(heldLines(held, "unread")).toEqual(["The little white ones he gave up"]);
  expect(asideLines(held, reviewRows(held, RULES))).toEqual([]);
  expect(heldLines(FOUND, "state")).toEqual([]);
});

test("a held line is said for a row that came into a doubt of its own too, and such a row waits on no tap", () => {
  const state = { kind: "state", lines: ["Stopped in March"] } as const;
  const own = [row("Alpha", { doubt: "unsure", why: state }), row("Bravo", { doubt: "stopped", why: state })];
  expect(heldLines(own, "state")).toEqual(["Stopped in March"]);
  const aside = [row("Alpha", { doubt: "unsure", why: ASIDE })];
  expect(asideLines(aside, reviewRows(aside, RULES))).toEqual([]);
  // With no row to wave it off from, an aside's lines still show: as lines nobody read.
  expect(heldLines(aside, "unread")).toEqual(ASIDE.lines);
  const waited = [...aside, row("Bravo", { doubt: "page", why: ASIDE })];
  expect(heldLines(waited, "unread")).toEqual([]);
  expect(asideLines(waited, reviewRows(waited, RULES))).toEqual(ASIDE.lines);
  expect(
    heldForOrder([row("Alpha", { doubt: "page", why: { kind: "state", lines: ["x"], order: true } })]),
  ).toBe(true);
});

test("rows held because the order of directions isn't proved are known as such, with no line to show", () => {
  expect(
    heldForOrder([row("Alpha", { doubt: "page", why: { kind: "order", lines: [] } }), row("Bravo")]),
  ).toBe(true);
  expect(heldForOrder(FOUND)).toBe(false);
});

test("an Undo keeps the tick of a row the person ticked or unticked by hand since the tap", () => {
  const { rows, waved } = waveAside(FOUND, reviewRows(FOUND, RULES), RULES);
  // Alpha: unticked, then ticked again by hand.
  const by = tickRow(tickRow(rows, 0, RULES), 0, RULES);
  expect(ticked(unwaveAside(by, waved!))).toEqual([true, false, false, false, false]);
  // Untouched, the tap's own ticks go, as before.
  expect(ticked(unwaveAside(rows, waved!))).toEqual([false, false, false, false, false]);
  // A tick an answer earned since, on the strength of the tap, goes with the tap: it was never the person's.
  const freed = [
    row("Alpha", { doubt: "page", why: ASIDE, reading: { values: { name: "Alpha" }, unsure: ["size"] } }),
  ];
  const after = waveAside(freed, reviewRows(freed, RULES), RULES);
  const answered = editRow(after.rows, 0, "size", "small", RULES);
  expect(ticked(answered)).toEqual([true]);
  expect(unwaveAside(answered, after.waved!)).toMatchObject([{ ticked: false, doubt: "page" }]);
  // Done is the person's own look at the row: its tick stays.
  const looked = doneRow(after.rows, 0, RULES);
  expect(unwaveAside(looked, after.waved!)).toMatchObject([{ ticked: true, doubt: "page" }]);
});

test("an aside on a page whose order of directions isn't proved is nobody's to wave off: the order still holds", () => {
  const both = { ...ASIDE, order: true } as const;
  const held = [row("Alpha", { doubt: "page", why: both }), row("Echo", { doubt: "page", why: both })];
  const opened = reviewRows(held, RULES);
  // No tap is offered, the lines show as lines nobody read, and the order's own block still stands.
  expect(asideLines(held, opened)).toEqual([]);
  expect(heldLines(held, "unread")).toEqual(ASIDE.lines);
  expect(heldForOrder(held)).toBe(true);
  const { rows, waved } = waveAside(held, opened, RULES);
  expect(waved).toBeNull();
  expect(ticked(rows)).toEqual([false, false]);
  expect(rows.map((one) => one.doubt)).toEqual(["page", "page"]);
  // Beside rows that wait on the aside alone, only those are waved; the row held for its order waits on.
  const mixed = [row("Alpha", { doubt: "page", why: both }), row("Echo", { doubt: "page", why: ASIDE })];
  const after = waveAside(mixed, reviewRows(mixed, RULES), RULES).rows;
  expect(ticked(after)).toEqual([false, true]);
  expect(after.map((one) => one.doubt)).toEqual(["page", null]);
});

test("rows kept from an earlier look bring the waved aside and its Undo back", () => {
  const opened = reviewRows(FOUND, RULES);
  expect(wavedIn(FOUND, opened)).toBeNull();
  const { rows, waved } = waveAside(FOUND, opened, RULES);
  // Left and opened again: the sheet has only the rows.
  expect(wavedIn(FOUND, rows)).toEqual(waved);
  expect(unwaveAside(rows, wavedIn(FOUND, rows)!)).toEqual(unwaveAside(rows, waved!));
});

// A heading the page prints over rows, asked about once in its own words.
const MIGRAINE = { kind: "heading", lines: ["MEDS FOR A MIGRAINE"] } as const;
const TRIED = { kind: "heading", lines: ["TRIED AND FAILED"] } as const;
const HEADED = [
  row("Alpha", { doubt: "page", why: MIGRAINE }),
  row("Bravo", { doubt: "unsure", why: MIGRAINE }),
  row("Charlie", { doubt: "page", why: MIGRAINE }),
  row("Echo", { doubt: "page", why: TRIED }),
  row("Foxtrot", { doubt: "page", why: TRIED }),
];
const [FIRST, SECOND] = headingsOf(HEADED) as [
  ReturnType<typeof headingsOf>[number],
  ReturnType<typeof headingsOf>[number],
];

test("the headings to ask about come in the page's order, each with all its rows", () => {
  expect(headingsOf(HEADED).map(({ lines, ids }) => [lines, ids])).toEqual([
    [["MEDS FOR A MIGRAINE"], [0, 1, 2]],
    [["TRIED AND FAILED"], [3, 4]],
  ]);
  expect(headingsOf(FOUND)).toEqual([]);
  const rows = reviewRows(HEADED, RULES);
  expect(ticked(rows)).toEqual([false, false, false, false, false]);
  expect(headingAnswer(HEADED, rows, FIRST)).toBeNull();
  // Not the block for lines nothing read: the question shows them.
  expect(heldLines(HEADED, "unread")).toEqual([]);
});

test("Yes ticks a heading's rows with nothing else against them, and no other heading's", () => {
  const rows = answerHeading(HEADED, reviewRows(HEADED, RULES), RULES, FIRST, "yes");
  expect(ticked(rows)).toEqual([true, false, true, false, false]);
  expect(headingAnswer(HEADED, rows, FIRST)).toBe("yes");
  expect(headingAnswer(HEADED, rows, SECOND)).toBeNull();
  // A row with a doubt of its own still waits on it, and its page's hold stays with it.
  expect(holdsOf(rows[1]!, RULES)).toEqual(["lines", "page"]);
});

test("No leaves a heading's rows unticked and held: nothing of the app's ticks one, and each is tickable alone", () => {
  const rows = answerHeading(HEADED, reviewRows(HEADED, RULES), RULES, SECOND, "no");
  expect(ticked(rows)).toEqual([false, false, false, false, false]);
  expect(headingAnswer(HEADED, rows, SECOND)).toBe("no");
  expect(tickAllOf(rows, RULES, 1)).toBeNull();
  expect(rows.slice(3).map((one) => holdsOf(one, RULES))).toEqual([["page"], ["page"]]);
  const one = tickRow(rows, 3, RULES);
  expect(ticked(one)).toEqual([false, false, false, true, false]);
});

test("an answer can be changed and taken back; a tick given by hand is the person's through any answer", () => {
  const byHand = tickRow(reviewRows(HEADED, RULES), 2, RULES);
  const yes = answerHeading(HEADED, byHand, RULES, FIRST, "yes");
  expect(ticked(yes)).toEqual([true, false, true, false, false]);
  const no = answerHeading(HEADED, yes, RULES, FIRST, "no");
  expect(ticked(no)).toEqual([false, false, true, false, false]);
  const back = answerHeading(HEADED, no, RULES, FIRST, null);
  expect(ticked(back)).toEqual([false, false, true, false, false]);
  expect(back.map((one) => one.doubt)).toEqual(["page", "unsure", "page", "page", "page"]);
  expect(headingAnswer(HEADED, back, FIRST)).toBeNull();
});

test("a row the person unticked after Yes stays so when Yes is given again", () => {
  const yes = answerHeading(HEADED, reviewRows(HEADED, RULES), RULES, FIRST, "yes");
  const unticked = tickRow(yes, 0, RULES);
  const again = answerHeading(
    HEADED,
    answerHeading(HEADED, unticked, RULES, FIRST, null),
    RULES,
    FIRST,
    "yes",
  );
  expect(ticked(again)).toEqual([false, false, true, false, false]);
});

test("rows all ticked by hand have answered their heading", () => {
  const rows = tickRow(tickRow(reviewRows(HEADED, RULES), 3, RULES), 4, RULES);
  expect(headingAnswer(HEADED, rows, SECOND)).toBe("yes");
  expect(headingAnswer(HEADED, rows, FIRST)).toBeNull();
});
