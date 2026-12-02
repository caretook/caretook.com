import type { Device } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";
import type { ActionResult } from "~/lib/core/api";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { refuse } from "~/lib/core/api";
import { forbidden, missing } from "~/lib/timeline/timeline.sync";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { entryMember, entryNeed, TEST_USER, todo } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { CARDIOLOGY, DENTIST, NOW, openPlanner, PLANNER_URL, RIDE, SAM, THERAPY } from "./plannerWorld";

// Where focus goes when a claim, or giving one back, takes a row out of the
// Planner's filtered list: an event's row or a todo's, to either kind; and a
// refused Undo once the row has gone. Where it goes among todos alone is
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

const { claim, remove, roles, person } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const YOU = fill(person.you, { name: TEST_USER.name });

const ROW = ({ id }: Row) =>
  document.querySelector<HTMLElement>(`main :is([data-upcoming-item="${id}"], [data-todo="${id}"])`);
const CLAIM = (row: Row) => ROW(row)?.querySelector<HTMLElement>("[data-claim]") ?? null;
const X = (row: Row) =>
  ROW(row)?.querySelector<HTMLElement>(
    `[data-chip="${entryMemberId(row.id, "driver", TEST_USER.id)}"] button, [data-todo-side] [data-chip] button`,
  ) ?? null;
/** What opens a row: the stretched link. */
const LINK = (row: Row) => ROW(row)?.querySelector<HTMLElement>(":scope > a") ?? null;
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

describe("giving it back under Assigned to me", () => {
  const give = async (role: GroupRole, [, rows, goes, to]: Case) => {
    await open("mine", fixturesOf(rows, needed, held), role);
    await lists(rows);
    await userEvent.click(await found(() => X(goes)));
    await gone(goes);
    await focused(() => (to ? LINK(to) : MAIN()));
  };

  test.each(POSITIONS.map((at) => cases(HELD)[at]!))("viewer, %s", (...each) => give("viewer", each));

  test("caretaker, an event: to the next, an event", () => give("caretaker", cases(HELD)[0]!));
});

/** A writer's own claim where nobody is needed is taken off, not released. */
test.each<[string, Row, Fixture[]]>([
  ["on a cancelled event", DENTIST, [needed(DENTIST)]],
  ["on one that needs nobody", CARDIOLOGY, []],
])("a writer's own claim %s: focus goes to the next row", async (_, goes, needs) => {
  const rows = [HELD.before, goes, HELD.after];
  await open("mine", [...fixturesOf(rows, held), ...needs], "caretaker");
  await lists(rows);
  await userEvent.click(await found(() => X(goes)));
  await gone(goes);
  await focused(() => LINK(HELD.after));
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

describe("an Undo that takes the row out", () => {
  const CLAIM_OF = (row: Row, role: "driver" | "going") =>
    ROW(row)?.querySelector<HTMLElement>(`[data-open-need=${role}] [data-claim]`) ?? null;
  /** Two open roles: take the driver, give it back, take going. Undoing the giving back fills both. */
  const leaveOneToUndo = async () => {
    const rows = [FREE.before, CARDIOLOGY, RIDE];
    const device = await open("unassigned", [...fixturesOf(rows, needed), entryNeed(CARDIOLOGY.id, "going")]);
    await lists(rows);
    await userEvent.click(await found(() => CLAIM_OF(CARDIOLOGY, "driver")));
    await userEvent.click(await found(() => X(CARDIOLOGY)));
    await userEvent.click(await found(() => CLAIM_OF(CARDIOLOGY, "going")));
    await waitUntil(() => !CLAIM_OF(CARDIOLOGY, "going") && CLAIM_OF(CARDIOLOGY, "driver"), "going taken");
    await device.settle();
    const undo = page
      .getByRole("alertdialog", { name: fill(claim.released, { role: roles.driver }), exact: true })
      .getByRole("button", { name: "Undo" });
    await expect.element(undo).toBeVisible();
    return { device, undo: undo.element() as HTMLElement };
  };

  test("by key, focus goes on from the toasts to the next row", async () => {
    const { undo } = await leaveOneToUndo();
    // Reached from nothing focused, the closing toast hands focus to the next toast.
    (document.activeElement as HTMLElement | null)?.blur();
    undo.focus();
    await userEvent.keyboard("{Enter}");
    await gone(CARDIOLOGY);
    await focused(() => LINK(RIDE));
  });

  test("focus the user moved elsewhere on the page stays", async () => {
    const { device, undo } = await leaveOneToUndo();
    const elsewhere = await found(() => LINK(FREE.before));
    undo.click();
    elsewhere.focus();
    await gone(CARDIOLOGY);
    await device.settle();
    await focused(() => elsewhere);
  });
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

  test.each<[string, GroupRole, ((entry: Row) => Fixture)[]]>([
    ["given back", "viewer", [needed, held]],
    ["taken off by a writer", "caretaker", [held]],
  ])("an event %s", async (_, role, has) => {
    const device = await open("mine", fixturesOf([HELD.before, CARDIOLOGY, RIDE], ...has), role);
    await stays(device, () => X(CARDIOLOGY), CARDIOLOGY, HELD.before);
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

  test("of giving it back: someone else took it meanwhile", async () => {
    const device = await open("mine", fixturesOf([CARDIOLOGY, RIDE], needed, held));
    await userEvent.click(await found(() => X(CARDIOLOGY)));
    await gone(CARDIOLOGY);
    await device.sync(entryMember(CARDIOLOGY.id, "driver", { userId: SAM.id }));
    await undoIn(claim.released);
    await inToast(refuse("Someone else already has this"));
    expect(ROW(CARDIOLOGY)).toBeNull();
  });

  test("of a writer taking theirs off: the event deleted meanwhile", async () => {
    const device = await open("mine", fixturesOf([CARDIOLOGY, RIDE], held), "caretaker");
    await userEvent.click(await found(() => X(CARDIOLOGY)));
    await gone(CARDIOLOGY);
    await device.unsync([CARDIOLOGY]);
    await undoIn(remove.removed, { name: YOU });
    await inToast(missing);
  });
});
