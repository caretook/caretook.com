import type { ScanRow } from "@caretook/data/domain";
import type { ReviewRules } from "./reviewRows";

import { describe, expect, test } from "vitest";
import { answerAsk, askedNo, askOf, seenChange } from "./asideRows";
import { doneRow, editRow, reviewRows, tickRow } from "./reviewRows";

// The list's one question on the review: what an answer does to the rows. Its law: no row under an unanswered
// or a "one by one" question is ever ticked by the app; only a No, or the person's own tick, ticks one.

type Key = "name" | "size";
const ASK = {
  kind: "ask",
  lines: ["Cedar Hollow Family Practice", "Ask Noor about the parking pass"],
} as const;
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
  row("Alpha", { doubt: "page", why: ASK }),
  row("Bravo", { doubt: "stopped", why: ASK }),
  row("Charlie", { doubt: "unsure", why: ASK }),
  row("Delta", { doubt: "page", why: ASK }),
  row("Echo", { doubt: "page", why: ASK }),
];
const ask = askOf(FOUND)!;
const ticked = (rows: readonly { ticked: boolean }[]) => rows.map((one) => one.ticked);
const NONE = [false, false, false, false, false];

test("the question is of the lines, each once, and of the rows that wait on nothing else", () => {
  expect(ask.lines).toEqual(ASK.lines);
  expect(ask.ids).toEqual([0, 3, 4]);
  expect(askOf([row("Alpha"), row("Bravo", { doubt: "unsure" })])).toBeNull();
});

test("a No ticks the rows with nothing else against them: never a stopped one, one in doubt, one here", () => {
  const opened = reviewRows(FOUND, RULES);
  expect(ticked(opened)).toEqual(NONE);
  expect(askedNo(opened, ask)).toBe(false);
  const rows = answerAsk(opened, RULES, ask, "no");
  expect(ticked(rows)).toEqual([true, false, false, false, true]);
  expect(rows.map((one) => one.doubt)).toEqual([null, "stopped", "unsure", null, null]);
  expect(askedNo(rows, ask)).toBe(true);
});

test("taking the No back unticks what it ticked, and keeps the person's own tick and what they typed", () => {
  const no = answerAsk(reviewRows(FOUND, RULES), RULES, ask, "no");
  const typed = editRow(no, 4, "size", "large", RULES);
  const byHand = tickRow(tickRow(typed, 0, RULES), 0, RULES);
  const back = answerAsk(byHand, RULES, ask, null);
  expect(ticked(back)).toEqual([true, false, false, false, false]);
  expect(back[4]!.values.size).toBe("large");
  expect(back.map((one) => one.doubt)).toEqual(["page", "stopped", "unsure", "page", "page"]);
});

test("a row the person unticked stays so through a No", () => {
  const opened = reviewRows(FOUND, RULES);
  const off = tickRow(tickRow(opened, 0, RULES), 0, RULES);
  expect(ticked(answerAsk(off, RULES, ask, "no"))).toEqual([false, false, false, false, true]);
});

describe("the law: unanswered or one by one, the app ticks no row under the question", () => {
  const opened = reviewRows(FOUND, RULES);
  // Whatever is done to the rows short of a No or the person's own tick: values typed, a row looked at and
  // said Done, an answer given and taken back, one by one chosen.
  const WAYS: [string, (rows: typeof opened) => typeof opened][] = [
    ["nothing", (rows) => rows],
    ["one by one", (rows) => answerAsk(rows, RULES, ask, "one")],
    ["a No taken back", (rows) => answerAsk(answerAsk(rows, RULES, ask, "no"), RULES, ask, null)],
    ["a No, then one by one", (rows) => answerAsk(answerAsk(rows, RULES, ask, "no"), RULES, ask, "one")],
    ["a value typed into a waiting row", (rows) => editRow(rows, 0, "size", "large", RULES)],
    [
      "a value typed, then one by one",
      (rows) => answerAsk(editRow(rows, 3, "size", "large", RULES), RULES, ask, "one"),
    ],
  ];
  test.each(WAYS)("%s", (_, way) => {
    const rows = way(opened);
    for (const one of rows.filter((each) => ask.ids.includes(each.id))) {
      expect(one.ticked && !one.own, `${one.values.name} was ticked by the app`).toBe(false);
    }
  });

  test("the person's own look at a row (Done) is theirs: it ticks that row and no other", () => {
    const rows = doneRow(answerAsk(opened, RULES, ask, "one"), 0, RULES);
    expect(ticked(rows).slice(1)).toEqual([false, false, false, false]);
  });
});

test("a list the reader holds itself says which lines tripped it, and has no question", () => {
  const held = {
    kind: "unread",
    lines: ["Our list", "She gave these up"],
    changes: ["She gave these up"],
  } as const;
  const found = [row("Alpha", { doubt: "page", why: held }), row("Bravo", { doubt: "page", why: held })];
  expect(askOf(found)).toBeNull();
  expect(seenChange(found)).toEqual({ lines: [...held.lines], changes: new Set(held.changes) });
  expect(seenChange(FOUND)).toBeNull();
});
