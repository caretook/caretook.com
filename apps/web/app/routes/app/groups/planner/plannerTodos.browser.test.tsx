import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { useParams } from "react-router";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as plannerRoute from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { shortHold } from "../../../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { at, fx, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import { addDays, localDate } from "@caretook/data/domain";

// Todos on the Planner tab: open dated todos under their day
// (overdue first under Today), a tick for whoever may complete them, a link
// to the todo, and none under a kind or author filter. Placement and order
// are lib/todos/plannerTodos.ts's unit tests; this is what's on the screen.

const PLANNER = `/app/groups/${TEST_GROUP.id}/planner`;

/** Stands in for the todo page. */
function TodoProbe() {
  const { todoId } = useParams();
  return (
    <main>
      <h1>Todo page {todoId}</h1>
    </main>
  );
}

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/planner", module: plannerRoute },
  { path: "/app/groups/:groupId/todos/:todoId", module: { default: TodoProbe } },
];

const today = localDate(new Date(), TEST_TIME_ZONE);
const day = (n: number) => addDays(today, n);

const SAM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c02";
const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });

const LATE = todo({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c11", title: "Call the pharmacy", dueOn: day(-2) });
const MINE = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c12",
  title: "Pick up the walker",
  dueOn: today,
  assigneeId: TEST_USER.id,
});
const SAMS = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c13",
  title: "Fax the form",
  dueOn: day(3),
  dueTime: "15:30",
  assigneeId: SAM_ID,
});

const world = () => [
  SAM,
  LATE,
  MINE,
  SAMS,
  todo({ title: "Sort the batteries" }),
  todo({
    title: "Book the eye exam",
    dueOn: today,
    doneAt: at(new Date(Date.now() - 60_000)),
    doneBy: SAM_ID,
  }),
  todo({ title: "Deleted errand", dueOn: today, deletedAt: at(new Date(Date.now() - 60_000)) }),
  fx.event({ title: "Cardiology follow-up", occurredAt: at(new Date(Date.now() + 3 * 86_400_000)) }),
];

const open = (role: GroupRole = "owner", query = "") =>
  renderWithDevice({ route: ROUTES, url: `${PLANNER}${query}`, role, fixtures: world() });

/** The todo rows' titles in a day's section, in order. */
const todoTitles = (key: string) =>
  [...document.querySelectorAll(`[data-day="${key}"] [data-planner-todo] [data-todo-title]`)].map((el) =>
    el.textContent?.trim(),
  );
const allTodos = () => [...document.querySelectorAll<HTMLElement>("[data-planner-todo]")];
const ticks = () => [...document.querySelectorAll<HTMLInputElement>("[data-planner-todo] [data-todo-tick]")];
const rowOf = (t: { id: string }) => document.querySelector<HTMLElement>(`[data-planner-todo="${t.id}"]`);
const assigneeOf = (t: { id: string }) => rowOf(t)?.querySelector<HTMLElement>("[data-todo-assignee]");
/** A row's ⋯ items, the menu closed again after. */
const menuItems = async (title: string) => {
  await userEvent.click(page.getByRole("button", { name: `Actions for ${title}`, exact: true }));
  await expect.element(page.getByRole("menu")).toBeVisible();
  const items = [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  return items;
};

/** `Intl` puts a narrow no-break space before AM and PM; read it as a plain one. */
const plain = (text: string | null | undefined) => text?.replace(/[\u00a0\u202f]/g, " ");

describe("todos on the Planner tab", () => {
  test("a writer sees open dated todos under their day, overdue first under Today, each with a tick and a link", async () => {
    await open();
    await expect.poll(() => todoTitles(today)).toEqual(["Call the pharmacy", "Pick up the walker"]);
    expect(todoTitles(day(3))).toEqual(["Fax the form"]);
    // Undated, done and deleted todos aren't upcoming.
    expect(allTodos()).toHaveLength(3);
    expect(document.querySelector('[data-day="now"] [data-planner-todo]')).toBeNull();
    // The day of an appointment holds both.
    const fri = document.querySelector(`[data-day="${day(3)}"]`)!;
    expect(fri.querySelector("[data-upcoming-item]")).toBeTruthy();

    const late = rowOf(LATE)!;
    expect(late.dataset.todoState).toBe("overdue");
    expect(late.querySelector("[data-todo-due]")?.textContent).toBe("Overdue · 2 days");
    expect(late.querySelector("[data-todo-assignee]")).toBeNull();
    expect(late.querySelector("[data-claim]")).not.toBeNull();
    // The assignee is their avatar, named for them: no name badge.
    for (const [row, name] of [
      [MINE, "you"],
      [SAMS, "Sam Okafor"],
    ] as const) {
      expect(assigneeOf(row)?.getAttribute("aria-label")).toBe(name);
      expect(assigneeOf(row)?.querySelector("[data-avatar-neutral]")).toBeNull();
      expect(rowOf(row)?.textContent).not.toContain(name);
    }
    expect(ticks()).toHaveLength(3);

    const link = late.querySelector<HTMLAnchorElement>("a[data-todo-title]")!;
    expect(link.getAttribute("href")).toBe(`/app/groups/${TEST_GROUP.id}/todos/${LATE.id}`);
    await userEvent.click(link);
    await expect.element(page.getByRole("heading", { name: `Todo page ${LATE.id}` })).toBeInTheDocument();
  });

  test("a todo row is the Todos list's: its time in the due line, a writer's ⋯ at its right with Add subtask (B-2009)", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    await open();
    await expect.poll(() => rowOf(SAMS)?.dataset.todoLook).toBe("list");
    const row = rowOf(SAMS)!;
    expect(plain(row.querySelector("[data-todo-due]")?.textContent)).toContain("3:30 PM");
    const menu = row.querySelector("[data-todo-menu]")!.getBoundingClientRect();
    expect(menu.left).toBeGreaterThan(row.querySelector("[data-todo-title]")!.getBoundingClientRect().right);
    // In the row's padding (`-me-2`), as on the Todos list: 8px past the row's box.
    expect(Math.abs(menu.right - 8 - row.getBoundingClientRect().right)).toBeLessThan(1);
    expect(await menuItems("Fax the form")).toEqual(["Add step", "Edit", "Manage tags", "Delete"]);

    // And the checkbox still completes it.
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Fax the form” done" }));
    await expect.element(page.getByRole("alertdialog", { name: "Done: Fax the form" })).toBeInTheDocument();
    await expect.poll(() => rowOf(SAMS)).toBeNull();
  });

  test("ticking a todo completes it (a done-only upload); it leaves the Planner tab, and Undo brings it back", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open();
    const tick = page.getByRole("checkbox", { name: "Mark “Call the pharmacy” done" });
    await expect.element(tick).toBeInTheDocument();
    await userEvent.click(tick);

    await expect
      .element(page.getByRole("alertdialog", { name: "Done: Call the pharmacy" }))
      .toBeInTheDocument();
    await expect.poll(() => todoTitles(today)).toEqual(["Pick up the walker"]);
    const patch = (await device.queued()).find((w) => w.op === "PATCH");
    expect(Object.keys(patch?.data ?? {}).sort()).toEqual(["done_at", "done_by"]);

    await userEvent.click(
      page
        .getByRole("alertdialog", { name: "Done: Call the pharmacy" })
        .getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => todoTitles(today)).toEqual(["Call the pharmacy", "Pick up the walker"]);
  });

  test("a viewer gets a tick only on the todo assigned to them", async () => {
    await open("viewer");
    await expect.poll(() => allTodos().length).toBe(3);
    expect(ticks().map((t) => t.getAttribute("aria-label"))).toEqual(["Mark “Pick up the walker” done"]);
    // The others still link to their page; no row has a ⋯.
    expect(rowOf(SAMS)?.querySelector("a[data-todo-title]")).toBeTruthy();
    expect(document.querySelector("main [data-todo-menu]")).toBeNull();
  });

  test("a viewer with nothing assigned sees the todos without ticks", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: PLANNER,
      role: "viewer",
      fixtures: [SAM, LATE, SAMS, todo({ title: "Pick up the walker", dueOn: today, assigneeId: SAM_ID })],
    });
    await expect.poll(() => allTodos().length).toBe(3);
    expect(ticks()).toEqual([]);
  });

  test("a kind or author filter hides the todos", async () => {
    await open("owner", "?kind=event");
    await expect.element(page.getByText("Cardiology follow-up")).toBeInTheDocument();
    expect(allTodos()).toEqual([]);
  });
});

describe("trees by day on the Planner tab (todo-subtasks-3)", () => {
  const PARENT = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2f0001";
  const STEP = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2f0002";
  const PACK = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2f0003";
  const PARENT_TITLE = "Get ready for the hospital stay";
  const tree = () => [
    todo({ id: PARENT, title: PARENT_TITLE, dueOn: day(2) }),
    todo({ id: STEP, title: "Arrange the dog sitter", parentId: PARENT, dueOn: day(1) }),
    todo({ id: PACK, title: "Pack the bag", parentId: PARENT }),
    todo({
      title: "Print the medication list",
      parentId: PARENT,
      doneAt: at(new Date(Date.now() - 60_000)),
      doneBy: TEST_USER.id,
    }),
  ];
  const openTree = (role: GroupRole = "owner") =>
    renderWithDevice({ route: ROUTES, url: `${PLANNER}?show=todos`, role, fixtures: tree() });
  /** The rows of a day's trees, as `id:look`, in order. */
  const rowsOn = (key: string) =>
    [
      ...document.querySelectorAll<HTMLElement>(`[data-day="${key}"] [data-planner-tree] [data-todo-look]`),
    ].map((r) => `${r.dataset.todo}:${r.dataset.todoLook}`);
  const titleIn = (key: string, id: string) =>
    document
      .querySelector(`[data-day="${key}"] [data-todo="${id}"] [data-todo-title]`)!
      .getBoundingClientRect();

  test("a day shows the tree, its top row and its steps indented; an earlier step's day shows it under a dimmed parent", async () => {
    await openTree();
    // The top row first, then its three steps (their sibling order is the tree's unit tests').
    await expect.poll(() => rowsOn(day(2)).length).toBe(4);
    const [top, ...steps] = rowsOn(day(2));
    expect(top).toBe(`${PARENT}:list`);
    expect(steps).toEqual(
      expect.arrayContaining([`${STEP}:list`, `${PACK}:list`, expect.stringMatching(/:list$/)]),
    );
    expect(steps.every((r) => r.endsWith(":list"))).toBe(true);
    const card = rowOf({ id: PARENT })!;
    expect(card.querySelector("[data-todo-progress]")?.textContent).toBe("1 of 3 done");
    // The steps sit under the top row's text, not under its tick.
    expect(titleIn(day(2), STEP).left).toBeGreaterThanOrEqual(titleIn(day(2), PARENT).left - 1);
    // Only the top row is a Planner row: a step is never one of its own.
    expect(allTodos()).toHaveLength(1);

    // Tomorrow: the step, under its parent dimmed (no tick, still its link).
    expect(rowsOn(day(1))).toEqual([`${PARENT}:context`, `${STEP}:list`]);
    const context = document.querySelector<HTMLElement>(`[data-day="${day(1)}"] [data-todo="${PARENT}"]`)!;
    expect(context.querySelector("[data-todo-tick]")).toBeNull();
    expect(context.querySelector("a")?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/todos/${PARENT}`,
    );
    expect(titleIn(day(1), STEP).left).toBeGreaterThan(titleIn(day(1), PARENT).left);
    expect(
      document.querySelector(`[data-day="${day(1)}"] [data-todo="${STEP}"] [data-todo-tick]`),
    ).toBeTruthy();
    // The undated step shows only in the whole tree.
    expect(document.querySelectorAll(`[data-todo="${PACK}"]`)).toHaveLength(1);
  });

  test("a writer adds a step from a row's ⋯; it shows in the tree", async () => {
    await openTree();
    await expect.poll(() => rowsOn(day(2)).length).toBe(4);
    // The dimmed parent on the step's day has no ⋯: only the top row does.
    expect(document.querySelectorAll(`[data-todo="${PARENT}"] [data-todo-menu]`)).toHaveLength(1);
    expect(
      document.querySelector(`[data-day="${day(1)}"] [data-todo="${PARENT}"] [data-todo-menu]`),
    ).toBeNull();
    await userEvent.click(page.getByRole("button", { name: `Actions for ${PARENT_TITLE}`, exact: true }));
    await userEvent.click(page.getByRole("menuitem", { name: "Add step" }));
    await userEvent.type(page.getByRole("textbox", { name: "New step" }), "Call the vet{Enter}");
    await expect
      .poll(() =>
        [...document.querySelectorAll(`[data-day="${day(2)}"] [data-planner-tree] [data-todo-title]`)].map(
          (t) => t.textContent?.trim(),
        ),
      )
      .toContain("Call the vet");
  });

  test("a viewer sees no add-a-step control", async () => {
    await openTree("viewer");
    await expect.poll(() => rowsOn(day(2)).length).toBe(4);
    expect(document.querySelectorAll("[data-todo-quick-add], [data-todo-menu]")).toHaveLength(0);
  });
});

// Subtasks on their own: `?subtasks=own` lists each
// dated todo as its own row on its own day, a subtask's with "Part of <parent>";
// the tabs carry the view; a todo at MAX_TODO_DEPTH has no quick add (B-994).
describe("subtasks on their own on the Planner tab", () => {
  const PARENT = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2f0101";
  const STEP = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2f0102";
  const KEYS = "5b2e8c10-4d7a-4f1e-9c3b-1a6f0e2f0103";
  const PARENT_TITLE = "Get ready for the hospital stay";
  const STEP_TITLE = "Arrange the dog sitter";
  const world = () => [
    todo({ id: PARENT, title: PARENT_TITLE, dueOn: day(2) }),
    todo({ id: STEP, title: STEP_TITLE, parentId: PARENT, dueOn: day(1) }),
    todo({ id: KEYS, title: "Leave the keys with the sitter", parentId: STEP, dueOn: day(1) }),
    todo({ title: "Pack the bag", parentId: PARENT }),
  ];
  const openOwn = (role: GroupRole = "owner") =>
    renderWithDevice({ route: ROUTES, url: `${PLANNER}?subtasks=own`, role, fixtures: world() });
  const cardsOn = (key: string) =>
    [...document.querySelectorAll<HTMLElement>(`[data-day="${key}"] [data-planner-todo]`)]
      .map((r) => r.dataset.plannerTodo)
      .sort();
  const partOf = (todoId: string) => rowOf({ id: todoId })?.querySelector("[data-todo-part-of]");
  const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
  const tabHref = (label: string) =>
    [
      ...document.querySelectorAll<HTMLAnchorElement>(
        'main nav[aria-label="Upcoming, past, todos or tags"] a',
      ),
    ]
      .find((a) => a.textContent?.trim() === label)
      ?.getAttribute("href");

  test("a step is its own row on its day, Part of its parent; the tabs carry the view; the deepest todo has no Add subtask", async () => {
    const device = await openOwn();
    await expect.poll(() => cardsOn(day(1))).toEqual([STEP, KEYS].sort());
    // The parent alone on its own day: no steps under it, no dimmed rows anywhere.
    expect(cardsOn(day(2))).toEqual([PARENT]);
    expect(document.querySelector('[data-todo-look="context"]')).toBeNull();
    expect(rowOf({ id: STEP })?.dataset.todoLook).toBe("list");

    expect(partOf(STEP)?.textContent).toBe(`Part of ${PARENT_TITLE}`);
    expect(partOf(STEP)?.querySelector("a")?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/todos/${PARENT}`,
    );
    expect(partOf(KEYS)?.textContent).toBe(`Part of ${STEP_TITLE}`);
    expect(partOf(PARENT)).toBeNull();

    // B-994: the step may take a subtask; its own subtask, at MAX_TODO_DEPTH, may not.
    expect(await menuItems(STEP_TITLE)).toContain("Add step");
    expect(await menuItems(PARENT_TITLE)).toContain("Add step");
    expect(await menuItems("Leave the keys with the sitter")).not.toContain("Add step");

    // The view's chip, and the tabs carry it (Past too, for the way back).
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    expect(tabHref("Todos")).toBe(`/app/groups/${TEST_GROUP.id}/todos?subtasks=own`);
    expect(tabHref("Past")).toBe(`${PLANNER}/past?subtasks=own`);

    // Clear all puts the trees back: tomorrow shows the step's branch under its dimmed parent, no card of its own.
    await userEvent.click(page.getByRole("button", { name: "Clear all" }));
    await expect.poll(() => device.location()).toBe(PLANNER);
    await expect.poll(() => cardsOn(day(1))).toEqual([]);
    expect(cardsOn(day(2))).toEqual([PARENT]);
  });
});
