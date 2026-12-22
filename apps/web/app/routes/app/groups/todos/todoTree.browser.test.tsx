import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as todosRoute from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { shortHold } from "../../../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { at, hoursAgo, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import { sheetFits } from "../../../../../test/sheet";
import { appUrls } from "~/lib/app-shell/appUrls";
import { clearTodoUndo } from "~/lib/todos/todoUndo";
import { addDays, localDate } from "@caretook/data/domain";

// The Todos tab shows trees: a subtask only inside
// its tree, indented, a done one struck in place (and not in Done); a parent
// with "n of m done" and a tick that ticks its subtasks too (or waits, for one
// who may not tick them all), its last
// subtask's toast offering Mark done (to those who may); a filter's match
// under its parent as a context row; a writer's Add subtask in every row's ⋯, a
// viewer's none; no "Part of" row. Done is trees too (B-1016), paged by tree. The seed's "Get ready for the hospital
// stay", in fictional form.

const LIST = `/app/groups/${TEST_GROUP.id}/todos`;
const ROUTES: DeviceRoute[] = [{ path: "/app/groups/:groupId/todos", module: todosRoute }];

const today = localDate(new Date(), TEST_TIME_ZONE);
const tomorrow = addDays(today, 1);

const id = (n: number) => `5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2d${String(n).padStart(4, "0")}`;
const PARENT = id(1);

const world = () => [
  todo({ id: PARENT, title: "Get ready for the hospital stay", dueOn: addDays(today, 5) }),
  todo({ id: id(2), title: "Pack the bag", parentId: PARENT }),
  todo({ id: id(3), title: "Arrange the dog sitter", parentId: PARENT, dueOn: tomorrow }),
  todo({
    id: id(4),
    title: "Print the medication list",
    parentId: PARENT,
    doneAt: at(new Date(Date.now() - 60_000)),
    doneBy: TEST_USER.id,
  }),
  todo({
    id: id(5),
    title: "Book the eye exam",
    createdAt: hoursAgo(1),
    doneAt: at(new Date(Date.now() - 120_000)),
    doneBy: TEST_USER.id,
  }),
  todo({ id: id(6), title: "Plan the birthday" }),
  todo({ id: id(7), title: "Order the cake", parentId: id(6), assigneeId: TEST_USER.id }),
];

const open = (role: GroupRole = "owner", url = LIST) =>
  renderWithDevice({ route: ROUTES, url, role, fixtures: world() });

const titles = (selector: string) =>
  [...document.querySelectorAll(`${selector} [data-todo-title]`)].map((el) => el.textContent?.trim());
const rowOf = (todoId: string) => document.querySelector(`[data-todo="${todoId}"]`);
const OPEN_SECTIONS = "[data-todo-section]:not([data-todo-section=done])";

afterEach(() => clearTodoUndo());

describe("the Todos tab's trees", () => {
  test("a tree shows its children under it, under its most urgent step's day; a writer adds two children from a row, and ticks the last open subtask of another tree, whose toast offers Mark done", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    await open();
    await expect.element(page.getByText("1 of 3 done")).toBeVisible();

    // The tree goes under its dated step's day (tomorrow), children in siblingOrder.
    expect(titles(`[data-todo-section="${tomorrow}"]`)).toEqual([
      "Get ready for the hospital stay",
      "Arrange the dog sitter",
      "Pack the bag",
      "Print the medication list",
    ]);
    expect(titles('[data-todo-section="undated"]')).toEqual(["Plan the birthday", "Order the cake"]);
    // Each todo is there once, and no row says "Part of".
    expect(document.querySelectorAll(`[data-todo="${id(3)}"]`)).toHaveLength(1);
    expect(document.querySelector("[data-todo-part-of]")).toBeNull();

    expect(rowOf(PARENT)?.querySelector("[data-todo-progress]")?.textContent).toBe("1 of 3 done");
    // A writer's parent tick ticks its open subtasks too, so it doesn't wait on them.
    const parentTick = page.getByRole("checkbox", { name: "Mark “Get ready for the hospital stay” done" });
    await expect.element(parentTick).toBeEnabled();
    // The row's mark says it; the tick shows no second count.
    expect(rowOf(PARENT)?.querySelector("[data-tick-progress]")).toBeNull();

    // The done subtask of an open tree is struck in its tree, not in Done.
    expect(titles('[data-todo-section="done"]')).toEqual(["Book the eye exam"]);
    expect(document.querySelector('[data-todo-section="done"] [data-done-more]')).toBeNull();

    // A writer's row adds subtasks from its ⋯ (no inline button): the field opens as a new step,
    // the last of the row's steps (B-2385), focused, and adds two children with Enter, staying last.
    expect(document.querySelector("main [data-todo-quick-add] button")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Actions for Get ready for the hospital stay" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Add step" }));
    const field = page.getByRole("textbox", { name: "New step" });
    await expect.element(field).toHaveFocus();
    const lastStep = () =>
      rowOf(PARENT)?.closest("li")?.querySelector(":scope > ul > li:last-child")?.contains(field.element());
    expect(lastStep()).toBe(true);
    await userEvent.keyboard("Buy the candles{Enter}");
    await expect.element(page.getByRole("link", { name: "Buy the candles" })).toBeVisible();
    await expect.element(field).toHaveFocus();
    expect(lastStep()).toBe(true);
    await userEvent.keyboard("Send the invites{Enter}");
    await expect.element(page.getByRole("link", { name: "Send the invites" })).toBeVisible();
    expect(
      titles(`[data-todo-section="${tomorrow}"]`).filter(
        (t) => t === "Buy the candles" || t === "Send the invites",
      ),
    ).toEqual(["Buy the candles", "Send the invites"]);
    // While it's open, the ⋯'s Add step is disabled (B-2385).
    await userEvent.click(page.getByRole("button", { name: "Actions for Get ready for the hospital stay" }));
    await expect.element(page.getByRole("menuitem", { name: "Add step" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menuitem", { name: "Add step" })).not.toBeInTheDocument();
    // Its close button (a phone has no Escape) closes it, focus back on the row's ⋯.
    await userEvent.click(
      page.getByRole("button", { name: "Stop adding steps to Get ready for the hospital stay" }),
    );
    await expect.element(field).not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Actions for Get ready for the hospital stay" }))
      .toHaveFocus();

    // Ticking a tree's last open subtask leaves the parent open and offers Mark done, which ticks it.
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Order the cake” done" }));
    const toast = page.getByRole("alertdialog", {
      name: "Done: Order the cake. Mark “Plan the birthday” done too?",
    });
    await expect.element(toast.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect.element(page.getByRole("checkbox", { name: "Mark “Plan the birthday” done" })).toBeEnabled();
    expect(titles('[data-todo-section="done"]')).not.toContain("Plan the birthday");

    await userEvent.click(toast.getByRole("button", { name: "Mark done" }));
    await expect.poll(() => titles('[data-todo-section="done"]')).toContain("Plan the birthday");
    await expect.element(page.getByRole("alertdialog", { name: "Done: Plan the birthday" })).toBeVisible();
  });

  test("Mine shows viewer@'s subtask under its parent, a context row; they may tick it, see no +, and their last subtask's tick offers no Mark done; a reader sees no move actions: no ⋯ on any step", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: `${LIST}?who=mine`,
      role: "viewer",
      fixtures: [...world(), todo({ id: id(8), title: "Buy the candles", parentId: id(6) })],
    });
    await expect.element(page.getByText("Order the cake")).toBeVisible();

    expect(titles(OPEN_SECTIONS)).toEqual(["Plan the birthday", "Order the cake"]);
    expect(document.querySelector("[data-todo-part-of]")).toBeNull();
    await expect.element(page.getByRole("checkbox", { name: "Mark “Order the cake” done" })).toBeEnabled();
    expect(document.querySelector("[data-todo-quick-add]")).toBeNull();
    // A reader sees no move actions: no ⋯ on any step.
    expect(document.querySelector("main [data-todo-menu]")).toBeNull();
  });

  test("a parent's tick runs down its steps, each later than the one above; held done in place, the tree is marked to fold, then leaves (B-2427)", async () => {
    await open();
    await userEvent.click(
      page.getByRole("checkbox", { name: "Mark “Get ready for the hospital stay” done" }),
    );
    await expect
      .element(page.getByRole("checkbox", { name: "Reopen “Arrange the dog sitter”" }))
      .toBeChecked();

    // Still in the open list, done; its top row folds with the list's leaving.
    const top = rowOf(PARENT)?.closest("li");
    expect(top?.closest(OPEN_SECTIONS)).not.toBeNull();
    expect(top?.hasAttribute("data-ticked-out")).toBe(true);
    // Its whole height, read before the fold caps it, is where the fold starts.
    expect(document.querySelector("[data-todos-leaving]")).toBeNull();
    expect(parseFloat(top?.style.getPropertyValue("--leave-from") ?? "")).toBe(top?.offsetHeight);
    // The steps wait their turn, top first: the parent at once, then each step later.
    const delays = [...(top?.querySelectorAll<HTMLElement>("[data-tick-box]") ?? [])].map(
      (box) => parseFloat(box.style.getPropertyValue("--tick-delay")) || 0,
    );
    expect(delays[0]).toBe(0);
    expect(delays.slice(1).every((ms, i) => ms > (delays[i] ?? 0))).toBe(true);

    await expect.poll(() => document.querySelector("[data-todos-leaving]")).not.toBeNull();
    await expect.poll(() => rowOf(PARENT)?.closest(OPEN_SECTIONS) ?? null).toBeNull();
  });
});

describe("a step's Move up and Move down", () => {
  const CANDLES = id(8);
  const steps = () =>
    [...(rowOf(id(6))?.closest("li")?.querySelectorAll(":scope > ul [data-todo-title]") ?? [])].map((el) =>
      el.textContent?.trim(),
    );
  const actions = (title: string) => page.getByRole("button", { name: `Actions for ${title}`, exact: true });
  const withCandles = () => [...world(), todo({ id: CANDLES, title: "Buy the candles", parentId: id(6) })];

  test("Move down on the first of two steps puts it second, focus back on its ⋯; the first has no Move up, the last no Move down", async () => {
    await renderWithDevice({ route: ROUTES, url: LIST, role: "owner", fixtures: withCandles() });
    await expect.element(page.getByText("Buy the candles")).toBeVisible();
    expect(steps()).toEqual(["Order the cake", "Buy the candles"]);

    await userEvent.click(actions("Order the cake"));
    await expect.element(page.getByRole("menuitem", { name: "Move down" })).toBeVisible();
    expect(document.querySelector('[role="menu"]')?.textContent).not.toContain("Move up");
    await userEvent.click(page.getByRole("menuitem", { name: "Move down" }));
    await expect.poll(steps).toEqual(["Buy the candles", "Order the cake"]);
    await expect.element(actions("Order the cake")).toHaveFocus();

    // Now last: Move up only. Reopened once the closed menu has faded out (reopened mid-fade, it gets no focus).
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("menuitem", { name: "Move up" })).toBeVisible();
    expect(document.querySelector('[role="menu"]')?.textContent).not.toContain("Move down");
    await userEvent.keyboard("{Escape}");
    // A top-level todo has neither.
    await userEvent.click(actions("Plan the birthday"));
    await expect.element(page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
    expect(document.querySelector('[role="menu"]')?.textContent).not.toMatch(/Move (up|down)/);
  });

  test("in a filtered tree, Move down on the first shown step moves it past the next shown one, not just the hidden one between", async () => {
    const fixtures = [
      ...world().filter((t) => t.id !== id(7)),
      todo({ id: id(7), title: "Order the cake", parentId: id(6), assigneeId: TEST_USER.id, position: 1 }),
      todo({ id: id(9), title: "Wrap the gift", parentId: id(6), position: 2 }),
      todo({ id: CANDLES, title: "Buy the candles", parentId: id(6), assigneeId: TEST_USER.id, position: 3 }),
    ];
    await renderWithDevice({ route: ROUTES, url: `${LIST}?who=mine`, role: "owner", fixtures });
    await expect.element(page.getByText("Buy the candles")).toBeVisible();
    expect(steps()).toEqual(["Order the cake", "Buy the candles"]);

    await userEvent.click(actions("Order the cake"));
    await userEvent.click(page.getByRole("menuitem", { name: "Move down" }));
    await expect.poll(steps).toEqual(["Buy the candles", "Order the cake"]);
  });
});

describe("the Todos tab's Done trees", () => {
  const MOVE = id(20);
  const ago = (minutes: number) => at(new Date(Date.now() - minutes * 60_000));
  const doneWorld = () => [
    ...world(),
    todo({ id: MOVE, title: "Move into the new room", doneAt: ago(10), doneBy: TEST_USER.id }),
    todo({ id: id(21), title: "Pack the books", parentId: MOVE, doneAt: ago(20), doneBy: TEST_USER.id }),
    todo({ id: id(22), title: "Label the boxes", parentId: MOVE, doneAt: ago(15), doneBy: TEST_USER.id }),
    todo({ id: id(23), title: "Tape the lids", parentId: id(22), doneAt: ago(16), doneBy: TEST_USER.id }),
    // Twenty older done todos: with the two trees above, Done has a second page.
    ...Array.from({ length: 20 }, (_, n) =>
      todo({ id: id(30 + n), title: `Old chore ${n + 1}`, doneAt: ago(60 + n), doneBy: TEST_USER.id }),
    ),
  ];
  const DONE = '[data-todo-section="done"]';
  const doneTops = () =>
    [...document.querySelectorAll(`${DONE} > [data-todo-tree] > li`)].map((li) =>
      li.querySelector("[data-todo]")?.getAttribute("data-todo"),
    );
  /** A row's `<li>`: its subtasks' list is inside it, after the row. */
  const itemOf = (todoId: string) => rowOf(todoId)?.closest("li");

  test("a done parent shows its done subtasks nested under it, the open tree's markup; Show more adds the next trees", async () => {
    await renderWithDevice({ route: ROUTES, url: LIST, role: "owner", fixtures: doneWorld() });
    await expect.element(page.getByText("Move into the new room")).toBeVisible();

    // One tree: the subtasks are rows inside the parent's row, a level down, indented.
    const move = itemOf(MOVE);
    expect(move?.closest(DONE)).not.toBeNull();
    expect(move?.querySelector(`:scope [data-todo-level="2"] [data-todo="${id(21)}"]`)).not.toBeNull();
    expect(move?.querySelector(`:scope [data-todo-level="2"] [data-todo="${id(22)}"]`)).not.toBeNull();
    expect(
      itemOf(id(22))?.querySelector(`:scope [data-todo-level="3"] [data-todo="${id(23)}"]`),
    ).not.toBeNull();
    for (const child of [id(21), id(22), id(23)]) {
      expect(document.querySelectorAll(`[data-todo="${child}"]`)).toHaveLength(1);
    }
    // Unticking reopens, as on any done row.
    await expect.element(page.getByRole("checkbox", { name: "Reopen “Pack the books”" })).toBeEnabled();

    // Newest completion first, a page of 20 whole trees.
    const first = doneTops();
    expect(first.slice(0, 2)).toEqual([id(5), MOVE]);
    expect(first).toHaveLength(20);
    expect(first).not.toContain(id(48));

    await userEvent.click(page.getByRole("button", { name: "Show more" }));
    await expect.poll(() => doneTops()).toHaveLength(22);
    expect(doneTops().slice(-2)).toEqual([id(48), id(49)]);
    await expect.element(page.getByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });
});

// Subtasks on their own: `?subtasks=own` lists each
// open todo as its own row under its own due, with "Part of" linking up, and
// a done step of an open tree in Done.
describe("the Todos tab with subtasks on their own", () => {
  const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
  const chips = () =>
    [...document.querySelectorAll("main [data-active-filter]")].map((c) => c.textContent?.trim());
  const sheet = () => page.getByRole("dialog", { name: "Filter todos" });
  const choice = (label: string) => sheet().getByRole("button", { name: label, exact: true });

  test("On their own in the filter sheet splits the trees: a subtask is its own row, Part of its parent; its tick works with Undo; a done step is in Done; In their tree puts them back", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open();
    await expect.element(filterButton()).toBeVisible();
    await userEvent.click(filterButton());
    await expect.element(sheet()).toBeVisible();
    await sheetFits();
    await userEvent.click(choice("On their own"));
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet()).not.toBeInTheDocument();
    await expect.poll(() => device.location()).toBe(`${LIST}?subtasks=own`);
    await expect.element(page.getByText("Arrange the dog sitter")).toBeVisible();

    expect(titles(`[data-todo-section="${tomorrow}"]`)).toEqual(["Arrange the dog sitter"]);
    expect(titles(`[data-todo-section="${addDays(today, 5)}"]`)).toEqual(["Get ready for the hospital stay"]);
    // Undated ones go newest first (`todoOrder`); the world's are made the same moment.
    expect(titles('[data-todo-section="undated"]').sort()).toEqual([
      "Order the cake",
      "Pack the bag",
      "Plan the birthday",
    ]);

    const partOf = rowOf(id(3))?.querySelector("[data-todo-part-of]");
    expect(partOf?.textContent).toBe("Part of Get ready for the hospital stay");
    expect(partOf?.querySelector("a")?.getAttribute("href")).toBe(appUrls.todo(TEST_GROUP.id, PARENT));
    expect(rowOf(PARENT)?.querySelector("[data-todo-part-of]")).toBeNull();
    // The parent keeps its progress and its waiting tick.
    expect(rowOf(PARENT)?.querySelector("[data-todo-progress]")?.textContent).toBe("1 of 3 done");

    // Done lists the done step of the open tree too, with its Part of; its own
    // query reruns after the switch, so wait for it.
    await expect
      .poll(() => titles('[data-todo-section="done"]'))
      .toEqual(["Print the medication list", "Book the eye exam"]);
    expect(rowOf(id(4))?.querySelector("[data-todo-part-of]")?.textContent).toBe(
      "Part of Get ready for the hospital stay",
    );

    // The chip says the view is on.
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    await expect.poll(() => chips()).toEqual(["On their own"]);

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Arrange the dog sitter” done" }));
    await expect.poll(() => titles(`[data-todo-section="${tomorrow}"]`)).toEqual([]);
    await expect.poll(() => titles('[data-todo-section="done"]')).toContain("Arrange the dog sitter");
    await userEvent.click(
      page
        .getByRole("alertdialog", { name: "Done: Arrange the dog sitter" })
        .getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => titles(`[data-todo-section="${tomorrow}"]`)).toEqual(["Arrange the dog sitter"]);

    // A second tap on On their own puts them back.
    await userEvent.click(filterButton());
    await expect.element(sheet()).toBeVisible();
    await sheetFits();
    await userEvent.click(choice("On their own"));
    await expect.poll(() => device.location()).toBe(LIST);
    await expect
      .poll(() => titles(`[data-todo-section="${tomorrow}"]`))
      .toEqual([
        "Get ready for the hospital stay",
        "Arrange the dog sitter",
        "Pack the bag",
        "Print the medication list",
      ]);
  });
});
