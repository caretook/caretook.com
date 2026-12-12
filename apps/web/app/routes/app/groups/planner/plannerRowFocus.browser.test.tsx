import type { Device } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";
import type { ActionResult } from "~/lib/core/api";

import { entryMembers as words } from "@caretook/data/i18n";
import { forbidden } from "~/lib/timeline/timeline.sync";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { entryMember, entryNeed, TEST_USER, todo } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { CARDIOLOGY, NOW, openPlanner, PLANNER_URL, RIDE, THERAPY } from "./plannerWorld";

// Where focus goes when a claim, or giving one back, takes a row out of the
// Planner's filtered list: an event's card or a todo's row (taken), or a
// todo's (given back), to either kind; and a refused Undo once the row has gone. Where it goes among todos alone is
// todoRowClaim's, and in a row that stays peopleSummary's. The device is
// offline throughout. Every name is made up.

type Row = { id: string };
type Todo = ReturnType<typeof todo>;
const MINE = { assigneeId: TEST_USER.id, claimed: 1 } as const;
/** Todos on days of their own, so the list's order is the days': before, between and after the events. */
const days = (who: Partial<typeof MINE>) => ({
  before: todo({ title: "Pick up the walker", dueOn: "2026-11-18", ...who }),
  between: todo({ title: "Call the pharmacy", dueOn: "2026-11-20", ...who }),
  after: todo({ title: "Fax the form", dueOn: "2026-11-22", ...who }),
});
const FREE = days({});
const HELD = days(MINE);

const needed = (entry: Row) => entryNeed(entry.id, "driver");
const held = (entry: Row, v: { claimed: 0 | 1 } = { claimed: 1 }) =>
  entryMember(entry.id, "driver", { userId: TEST_USER.id }, v);

/** Every todo here, by id. */
const TODOS = new Map([...Object.values(FREE), ...Object.values(HELD)].map((each) => [each.id, each]));
/** The todos among `rows`, and what each event among them `has` (the world has the events). */
const fixturesOf = (rows: readonly Row[], ...has: ((entry: Row) => Fixture)[]): Fixture[] =>
  rows.flatMap((row) => TODOS.get(row.id) ?? has.map((of) => of(row)));

const { claim, roles } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const ROW = ({ id }: Row) =>
  document.querySelector<HTMLElement>(`main :is([data-upcoming-item="${id}"], [data-todo="${id}"])`);
const CLAIM = (row: Row) => ROW(row)?.querySelector<HTMLElement>("[data-claim]") ?? null;
const X = (row: Row) => ROW(row)?.querySelector<HTMLElement>("[data-todo-claim] [data-chip] button") ?? null;
/** What opens a row: an event card's stretched link, a todo's title. */
const LINK = (row: Row) => ROW(row)?.querySelector<HTMLElement>(":scope > a, a[data-todo-title]") ?? null;
const MAIN = () => document.querySelector("main");
const focused = (el: () => Element | null) =>
  expect.poll(() => el() !== null && document.activeElement === el()).toBe(true);
const gone = (row: Row) => waitUntil(() => !ROW(row), "the row gone");
const undoIn = (text: string, values: Record<string, string> = { role: roles.driver }) =>
  userEvent.click(
    page.getByRole("alertdialog", { name: fill(text, values), exact: true }).getByRole("button", {
      name: "Undo",
    }),
  );
const inToast = (refusal: ActionResult) =>
  expect
    .element(page.getByRole("alertdialog", { name: refusal.ok ? "" : refusal.error, exact: true }))
    .toBeVisible();

const open = (who: "unassigned" | "mine", extra: Fixture[], role: GroupRole = "viewer") =>
  openPlanner({ url: `${PLANNER_URL}?who=${who}`, role, extra });
/** Every one of `rows` is listed, in this order. */
const lists = (rows: readonly Row[]) =>
  expect
    .poll(() =>
      [...document.querySelectorAll<HTMLElement>("main [data-upcoming-item], main [data-todo]")].map(
        ({ dataset }) => dataset.upcomingItem ?? dataset.todo,
      ),
    )
    .toEqual(rows.map((row) => row.id));

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

/** The rows listed, the one that goes, and where focus goes then (none: `main`). */
type Case = [name: string, rows: Row[], goes: Row, to: Row | null];
const cases = ({ before, between, after }: Record<"before" | "between" | "after", Todo>): Case[] => [
  ["an event: to the next, an event", [before, CARDIOLOGY, RIDE], CARDIOLOGY, RIDE],
  ["an event: to the next, a todo", [THERAPY, CARDIOLOGY, between], CARDIOLOGY, between],
  ["the last, an event: to the event before", [before, CARDIOLOGY, RIDE], RIDE, CARDIOLOGY],
  ["the last, an event: to the todo before", [before, CARDIOLOGY], CARDIOLOGY, before],
  ["the only event: to the page", [CARDIOLOGY], CARDIOLOGY, null],
  ["a todo: to the next, an event", [before, CARDIOLOGY, after], before, CARDIOLOGY],
  ["the last, a todo: to the event before", [before, CARDIOLOGY, between], between, CARDIOLOGY],
];
// Focus moves by the same function whatever the action, so the positions that
// differ in kind under the viewer, and the caretaker once each.
const POSITIONS = [0, 3, 4, 5];

describe("taking it under Needs someone", () => {
  const take = async (role: GroupRole, [, rows, goes, to]: Case) => {
    await open("unassigned", fixturesOf(rows, needed), role);
    await lists(rows);
    await userEvent.click(await found(() => CLAIM(goes)));
    await gone(goes);
    await focused(() => (to ? LINK(to) : MAIN()));
  };

  test.each(POSITIONS.map((at) => cases(FREE)[at]!))("viewer, %s", (...each) => take("viewer", each));

  test("caretaker, an event: to the next, an event", () => take("caretaker", cases(FREE)[0]!));
});

// An event's card has no × (giving a role back is on its page): a todo's goes, to either kind.
describe("giving a todo back under Assigned to me", () => {
  const give = async (role: GroupRole, [, rows, goes, to]: Case) => {
    await open("mine", fixturesOf(rows, needed, held), role);
    await lists(rows);
    await userEvent.click(await found(() => X(goes)));
    await gone(goes);
    await focused(() => (to ? LINK(to) : MAIN()));
  };

  test.each([5, 6].map((at) => cases(HELD)[at]!))("viewer, %s", (...each) => give("viewer", each));

  test("caretaker, a todo: to the next, an event", () => give("caretaker", cases(HELD)[5]!));
});

test("pressed by key, the same; its Undo brings the row back and focus stays", async () => {
  await open("unassigned", fixturesOf([CARDIOLOGY, RIDE], needed));
  (await found(() => CLAIM(CARDIOLOGY))).focus();
  await userEvent.keyboard("{Enter}");
  await gone(CARDIOLOGY);
  await focused(() => LINK(RIDE));
  await undoIn(claim.claimed);
  await found(() => CLAIM(CARDIOLOGY));
  await focused(() => LINK(RIDE));
});

describe("focus the user moved elsewhere stays", () => {
  const stays = async (device: Device, press: () => HTMLElement | null, goes: Row, at: Row) => {
    const control = await found(press);
    const elsewhere = await found(() => LINK(at));
    control.click();
    elsewhere.focus();
    await gone(goes);
    await device.settle();
    await focused(() => elsewhere);
  };

  test("an event taken", async () => {
    const device = await open("unassigned", fixturesOf([FREE.before, CARDIOLOGY, RIDE], needed));
    await stays(device, () => CLAIM(CARDIOLOGY), CARDIOLOGY, FREE.before);
  });
});

describe("a refused Undo, the row gone, is said in a toast", () => {
  test("of taking it: a writer put them on it meanwhile", async () => {
    const device = await open("unassigned", fixturesOf([CARDIOLOGY, RIDE], needed));
    await userEvent.click(await found(() => CLAIM(CARDIOLOGY)));
    await gone(CARDIOLOGY);
    await device.sync(held(CARDIOLOGY, { claimed: 0 }));
    await undoIn(claim.claimed);
    await inToast(forbidden);
    expect(ROW(CARDIOLOGY)).toBeNull();
  });
});
