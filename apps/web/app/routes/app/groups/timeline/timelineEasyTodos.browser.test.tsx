import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { shortHold } from "../../../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { at, fx, hoursAgo, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import { clearTodoUndo } from "~/lib/todos/todoUndo";
import * as timeline from "./route";
import { chooseEasyMode } from "./timelineWorld";
import { textContrast } from "../../../../../test/contrast";
import { found, waitUntil } from "../../../../../test/found";
import { addDays, localDate } from "@caretook/data/domain";

// Easy mode's "My todos" card, on the test device
// (offline): my open todos as trees in the shared row's easy look,
// overdue and today first, at most five with "See all",
// big ticks with Undo, for writers and viewers; a step of mine under its
// dimmed parent; nothing when I have none; the easy view's other regions as
// they were. The trees and the cap are easyTodoTrees.test.ts's; a grouped
// Undo toast is the todos screens'.

const ROUTES: DeviceRoute[] = [{ path: "/app/groups/:groupId/timeline", module: timeline }];
const URL = `/app/groups/${TEST_GROUP.id}/timeline`;

const today = localDate(new Date(), TEST_TIME_ZONE);
const day = (n: number) => addDays(today, n);

const SAM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7a02";
const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });
const mine = (title: string, v: Parameters<typeof todo>[0] = {}) =>
  todo({ title, assigneeId: TEST_USER.id, ...v });

/** Seven of mine (given out of order), one of Sam's and one of mine already done. */
const MANY = [
  SAM,
  mine("Sort the batteries", { createdAt: hoursAgo(5) }),
  mine("Fax the form", { dueOn: day(3) }),
  mine("Pick up the walker", { dueOn: today }),
  mine("Label the pill box", { createdAt: hoursAgo(2) }),
  mine("Call the pharmacy", { dueOn: day(-2) }),
  mine("Drive to physio", { dueOn: day(1) }),
  mine("Water the plants", { dueOn: day(-1) }),
  todo({ title: "Book the eye exam", dueOn: day(-3), assigneeId: SAM_ID }),
  mine("Return the library book", { doneAt: at(new Date(Date.now() - 60_000)), doneBy: TEST_USER.id }),
];

const open = (role: GroupRole, fixtures: Fixture[], theme?: "light" | "dark") => {
  chooseEasyMode();
  return renderWithDevice({
    route: ROUTES,
    url: URL,
    role: null,
    theme,
    fixtures: [
      fx.member({ userId: TEST_USER.id, role }),
      fx.note({ occurredAt: at(new Date(Date.now() - 10 * 60_000)), text: "Slept well after lunch" }),
      ...fixtures,
    ],
  });
};

const card = () => document.querySelector<HTMLElement>("[data-easy-todos]");
const titles = () =>
  [...(card()?.querySelectorAll("[data-todo-look=easy] [data-todo-title]") ?? [])].map((el) =>
    el.textContent?.trim(),
  );
const seeAll = () => card()?.querySelector<HTMLAnchorElement>("[data-easy-todos-all]") ?? null;
const follows = (a: Element | null, b: Element | null) =>
  !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

afterEach(() => clearTodoUndo());

describe("My todos in easy mode", () => {
  test("a writer: mine only, overdue and today first, five at most, See all to Mine; between Upcoming and the tiles", async () => {
    await open("caretaker", MANY, "light");
    await waitUntil(() => titles().length === 5, "the card's todos");
    await expect.element(page.getByRole("region", { name: "My todos" })).toBeVisible();
    // The heading's icon reads at 3:1 on what it sits on (dark: the tick test below).
    expect(textContrast(await found(() => card()?.querySelector("h2 svg")))).toBeGreaterThanOrEqual(3);
    expect(titles()).toEqual([
      "Call the pharmacy",
      "Water the plants",
      "Pick up the walker",
      "Drive to physio",
      "Fax the form",
    ]);
    const states = [...card()!.querySelectorAll<HTMLElement>("[data-todo-look=easy]")].map(
      (li) => li.dataset.todoState,
    );
    expect(states).toEqual(["overdue", "overdue", "today", "upcoming", "upcoming"]);
    await expect.poll(() => card()?.querySelector("[data-todo-due]")?.textContent).toBe("Overdue · 2 days");
    expect(seeAll()?.textContent).toBe("See all 7 todos");
    expect(seeAll()?.getAttribute("href")).toBe(`/app/groups/${TEST_GROUP.id}/todos?who=mine`);
    // Big ticks, one per todo.
    const ticks = card()!.querySelectorAll<HTMLInputElement>("[data-todo-tick]");
    expect(ticks).toHaveLength(5);
    expect(ticks[0]?.getBoundingClientRect().width ?? 0).toBeGreaterThanOrEqual(32);

    // The other regions are where they were: Upcoming, then the card, the tiles, Remove, the box, the rows.
    // They can render after the card on a loaded machine (the tiles replace their skeleton
    // when their own query answers): wait for all of them first.
    const REGIONS = ["[data-quick-entry]", "[data-easy-now]", "[data-easy-tiles]", "[data-remove-last]"];
    await waitUntil(() => REGIONS.every((r) => !!document.querySelector(r)), "the easy view's regions");
    const box = document.querySelector("[data-quick-entry]");
    const now = document.querySelector("[data-easy-now]");
    const tiles = document.querySelector("[data-easy-tiles]");
    expect(follows(now, card())).toBe(true);
    expect(follows(card(), tiles)).toBe(true);
    expect(follows(tiles, document.querySelector("[data-remove-last]"))).toBe(true);
    expect(follows(document.querySelector("[data-remove-last]"), box)).toBe(true);
    await expect.element(page.getByText("Slept well after lunch")).toBeVisible();
    // The card isn't a tile.
    expect(tiles?.contains(card())).toBe(false);
  });

  test("a writer: a tick completes it with Undo in the toast, even for the last one; Undo brings it back", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open("owner", [mine("Pick up the walker", { dueOn: today })], "dark");
    const tick = page.getByRole("checkbox", { name: "Mark “Pick up the walker” done" });
    await expect.element(tick).toBeInTheDocument();
    // The heading's icon reads at 3:1 on what it sits on, in the dark theme too.
    expect(textContrast(await found(() => card()?.querySelector("h2 svg")))).toBeGreaterThanOrEqual(3);
    expect(seeAll()?.textContent).toBe("See all");
    await userEvent.click(tick);

    const toast = page.getByRole("alertdialog", { name: "Done: Pick up the walker" });
    await expect.element(toast).toBeInTheDocument();
    // The Undo is the shared toast's, so the card goes with its last todo.
    await expect.poll(() => card()).toBeNull();
    const done = await device.query<{ done_by: string | null }>("SELECT done_by FROM todo");
    expect(done).toEqual([{ done_by: TEST_USER.id }]);

    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await expect.poll(() => titles()).toEqual(["Pick up the walker"]);
    await expect.element(toast).not.toBeInTheDocument();
  });

  // The viewer's ticks are todos.browser's, the Easy helper's the next test's.
  test("an easy viewer: the card too, and ticking their own todo is a done-only change", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open("easy_viewer", [
      SAM,
      mine("Pick up groceries", { dueOn: today }),
      todo({ title: "Fax the form", dueOn: today, assigneeId: SAM_ID }),
    ]);
    await waitUntil(() => titles().length === 1, "the viewer's card");
    expect(titles()).toEqual(["Pick up groceries"]);
    // No box or tiles for viewers; the card is still there.
    expect(document.querySelector("[data-quick-entry]")).toBeNull();
    expect(document.querySelector("[data-easy-tiles]")).toBeNull();

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Pick up groceries” done" }));
    await expect
      .element(page.getByRole("alertdialog", { name: "Done: Pick up groceries" }))
      .toBeInTheDocument();
    const patch = (await device.queued()).find((w) => w.op === "PATCH");
    expect(Object.keys(patch?.data ?? {}).sort()).toEqual(["done_at", "done_by"]);
    // The card can still show the todo before its query catches up: wait for
    // it to go, so the title coming back below is the Undo's write landing
    // (and the test doesn't end, closing the database, mid-write: B-475).
    await expect.poll(() => titles()).toEqual([]);
    await userEvent.click(
      page
        .getByRole("alertdialog", { name: "Done: Pick up groceries" })
        .getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => titles()).toEqual(["Pick up groceries"]);
    // The undo's write lands before the test ends (the title shows before it does).
    await expect
      .poll(async () => {
        const [row] = await device.query<{ done_at: string | null }>(
          "SELECT done_at FROM todo WHERE title = 'Pick up groceries'",
        );
        return row?.done_at;
      })
      .toBeNull();
    await device.settle();
  });

  test("an Easy helper: their assigned step under its dimmed parent with the big tick, and they tick it with Undo; their parent waits on its subtasks (todo-subtasks-3)", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const BIRTHDAY = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2e0001";
    const READY = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2e0002";
    const device = await open("easy_helper", [
      SAM,
      todo({ id: BIRTHDAY, title: "Plan the birthday" }),
      mine("Order the cake", { parentId: BIRTHDAY }),
      todo({ title: "Send the invites", parentId: BIRTHDAY }),
      mine("Get ready for the hospital stay", { id: READY, dueOn: day(5) }),
      todo({ title: "Pack the bag", parentId: READY, assigneeId: SAM_ID }),
    ]);
    // Mine whole (its step that isn't mine too), then my step's branch; not my step's sibling.
    await waitUntil(() => titles().length === 3, "the helper's card");
    expect(titles()).toEqual(["Get ready for the hospital stay", "Pack the bag", "Order the cake"]);
    expect(card()?.textContent).not.toContain("Send the invites");
    // An Easy helper has the box and the tiles too.
    await expect.poll(() => !!document.querySelector("[data-quick-entry]")).toBe(true);
    await expect.poll(() => !!document.querySelector("[data-easy-tiles]")).toBe(true);

    const parent = card()!.querySelector<HTMLElement>(`[data-todo="${BIRTHDAY}"]`)!;
    expect(parent.dataset.todoLook).toBe("context");
    expect(parent.className).toContain("opacity-60");
    // No tick of its own: a greyed, inert box the guide line drops from.
    expect(parent.querySelector("[data-todo-tick]")).toBeNull();
    expect(parent.querySelector<HTMLInputElement>("[data-todo-place-tick]")?.disabled).toBe(true);
    expect(parent.querySelector("a")?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/todos/${BIRTHDAY}`,
    );
    // The step sits under it, in its list item, with the big tick.
    const cakeTick = page.getByRole("checkbox", { name: "Mark “Order the cake” done" });
    await expect.element(cakeTick).toBeInTheDocument();
    expect(parent.closest("li")?.contains(cakeTick.element())).toBe(true);
    expect(cakeTick.element().getBoundingClientRect().width).toBeGreaterThanOrEqual(32);

    const readyRow = card()!.querySelector(`[data-todo="${READY}"]`);
    await expect.poll(() => readyRow?.querySelector("[data-todo-progress]")?.textContent).toBe("0 of 1 done");
    await expect
      .element(page.getByRole("checkbox", { name: "“Get ready for the hospital stay”: 0 of 1 steps done" }))
      .toBeDisabled();

    await userEvent.click(cakeTick);
    await expect.element(page.getByRole("alertdialog", { name: "Done: Order the cake" })).toBeInTheDocument();
    await expect.poll(() => titles()).toEqual(["Get ready for the hospital stay", "Pack the bag"]);
    expect(card()?.querySelector(`[data-todo="${BIRTHDAY}"]`)).toBeNull();
    const [cake] = await device.query<{ done_by: string | null }>(
      "SELECT done_by FROM todo WHERE title = 'Order the cake'",
    );
    expect(cake?.done_by).toBe(TEST_USER.id);
    const patch = (await device.queued()).find((w) => w.op === "PATCH");
    expect(Object.keys(patch?.data ?? {}).sort()).toEqual(["done_at", "done_by"]);

    await userEvent.click(
      page.getByRole("alertdialog", { name: "Done: Order the cake" }).getByRole("button", { name: "Undo" }),
    );
    await expect
      .poll(() => titles())
      .toEqual(["Get ready for the hospital stay", "Pack the bag", "Order the cake"]);
    await expect
      .poll(async () => {
        const [row] = await device.query<{ done_at: string | null }>(
          "SELECT done_at FROM todo WHERE title = 'Order the cake'",
        );
        return row?.done_at;
      })
      .toBeNull();
    await device.settle();
  });

  test("none of mine open: no card, and the rest of the view as before", async () => {
    await open("caretaker", [
      SAM,
      todo({ title: "Fax the form", dueOn: today, assigneeId: SAM_ID }),
      todo({ title: "Sort the batteries" }),
      mine("Return the library book", { doneAt: at(new Date(Date.now() - 60_000)), doneBy: TEST_USER.id }),
    ]);
    await waitUntil(() => !!document.querySelector("[data-easy-tiles]"), "the easy view");
    await expect.element(page.getByText("Slept well after lunch")).toBeVisible();
    expect(card()).toBeNull();
    expect(page.getByRole("region", { name: "My todos" }).query()).toBeNull();
    expect(document.querySelector("[data-quick-entry]")).not.toBeNull();
    expect(document.querySelector("[data-remove-last]")).not.toBeNull();
  });
});
