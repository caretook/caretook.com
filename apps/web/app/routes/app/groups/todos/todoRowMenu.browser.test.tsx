import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as editSheet from "./edit/route";
import * as todosRoute from "./route";
import * as plannerRoute from "../planner/route";
import * as todoPage from "../todo/route";
import { renderWithDevice } from "../../../../../test/device";
import { getByCss } from "../../../../../test/locators";
import { at, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import { clearTodoUndo } from "~/lib/todos/todoUndo";
import { localDate } from "@caretook/data/domain";

// A todo row's ⋯ (B-1022): the shared `TodoMenu` (Add subtask where one may
// go, Edit, Manage tags, Reopen once done, Delete, each with its icon), on
// the Planner's Todos tab (open trees and Done) for writers only; the row's
// chips are plain. Edit opens the edit sheet over the list
// and comes back to it, not to the todo's page; Delete acts at once, the
// row leaves while the list stays, and the toast's Undo brings the tree
// back. The page's own ⋯ is
// todo.browser.test.tsx's.

const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/planner", module: plannerRoute },
  { path: BASE, module: todosRoute, children: [{ path: `${BASE}/:todoId/edit`, module: editSheet }] },
  { path: `${BASE}/:todoId`, module: todoPage },
];
const PLANNER = `/app/groups/${TEST_GROUP.id}/planner`;
const LIST = `/app/groups/${TEST_GROUP.id}/todos`;
const MINE = `${LIST}?who=mine`;

const today = localDate(new Date(), TEST_TIME_ZONE);
const PARTY = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7e01",
  title: "Plan the party",
  dueOn: today,
  assigneeId: TEST_USER.id,
});
const INVITES = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7e02",
  title: "Send the invites",
  dueOn: today,
  parentId: PARTY.id,
  assigneeId: TEST_USER.id,
});
const STAMPS = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7e03",
  title: "Buy stamps",
  dueOn: today,
  parentId: INVITES.id,
  assigneeId: TEST_USER.id,
});
const BATTERIES = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7e04",
  title: "Sort the batteries",
  assigneeId: TEST_USER.id,
});
const EYES = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7e05",
  title: "Book the eye exam",
  assigneeId: TEST_USER.id,
  doneAt: at(new Date(Date.now() - 60_000)),
  doneBy: TEST_USER.id,
});
const world = () => [PARTY, INVITES, STAMPS, BATTERIES, EYES];

const open = (url = MINE, role: GroupRole = "owner") =>
  renderWithDevice({ route: ROUTES, url, role, fixtures: world() });

const rowOf = (id: string) => getByCss(`main [data-todo="${id}"]`);
const menuOf = (title: string) => page.getByRole("button", { name: `Actions for ${title}`, exact: true });
const items = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
const iconless = () =>
  [...document.querySelectorAll("[role=menuitem]")].filter((m) => !m.querySelector("svg"));
const openMenu = async (title: string) => {
  await userEvent.click(menuOf(title));
  await expect.element(page.getByRole("menu")).toBeVisible();
};
const live = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (await device.query<{ id: string }>("SELECT id FROM todo WHERE id = ? AND deleted_at IS NULL", [id]))
    .length;

afterEach(() => clearTodoUndo());

describe("a todo row's ⋯", () => {
  test("a writer's row has ⋯: Add subtask, Edit, Manage tags and Delete, and Reopen once done; Edit from the chip'd list saves back to it; Delete takes every subtask, and Undo brings the tree back", async () => {
    const device = await open();
    await expect.element(menuOf("Plan the party")).toBeVisible();
    await openMenu("Plan the party");
    expect(items()).toEqual(["Add subtask", "Edit", "Manage tags", "Delete"]);
    expect(iconless()).toEqual([]);
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    // No inline add-subtask button or tag control on the rows: their chips are plain.
    expect(document.querySelector("main [data-todo-quick-add], main [data-quick-tag-add]")).toBeNull();

    // A subtask row has its own (the deepest takes no subtask); a Done row adds Reopen, and it reopens.
    await openMenu("Buy stamps");
    expect(items()).toEqual(["Edit", "Manage tags", "Delete"]);
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await openMenu("Book the eye exam");
    expect(items()).toEqual(["Edit", "Manage tags", "Reopen", "Delete"]);
    expect(iconless()).toEqual([]);
    await userEvent.click(page.getByRole("menuitem", { name: "Reopen" }));
    await expect
      .poll(() => document.querySelector(`[data-todo-section=done] [data-todo="${EYES.id}"]`))
      .toBeNull();
    await expect.element(rowOf(EYES.id)).not.toHaveAttribute("data-todo-state", "done");

    // Edit from the Todos list with a chip: a save comes back to the list with its chip, not the todo's page.
    await openMenu("Sort the batteries");
    await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
    const dialog = page.getByRole("dialog", { name: "Edit todo" });
    await expect.element(dialog).toBeInTheDocument();
    // The sheet carries the list's chip, so the list under it keeps its filter.
    expect(device.location()).toBe(`${LIST}/${BATTERIES.id}/edit?who=mine`);
    await userEvent.fill(dialog.getByRole("textbox", { name: "Todo" }), "Sort the spare batteries");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect.poll(() => device.location()).toBe(MINE);
    await expect
      .element(getByCss(`main [data-todo="${BATTERIES.id}"] [data-todo-title]`))
      .toHaveTextContent("Sort the spare batteries");
    expect(document.querySelector("[data-todo-page]")).toBeNull();

    await openMenu("Plan the party");
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    expect(document.querySelector("dialog[open]")).toBeNull();
    await expect.element(rowOf(PARTY.id)).not.toBeInTheDocument();
    await expect.element(rowOf(STAMPS.id)).not.toBeInTheDocument();
    for (const gone of [PARTY, INVITES, STAMPS]) expect(await live(device, gone.id)).toBe(0);
    expect(device.location()).toBe(MINE);
    await expect.element(rowOf(BATTERIES.id)).toBeInTheDocument();

    const toast = page.getByRole("alertdialog", { name: "Deleted: Plan the party and 2 subtasks" });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    // Each row back in the local database with its title, and on the list again.
    await expect.poll(() => live(device, STAMPS.id)).toBe(1);
    const back = await device.query<{ id: string; title: string }>(
      "SELECT id, title FROM todo WHERE id IN (?, ?, ?) AND deleted_at IS NULL ORDER BY title",
      [PARTY.id, INVITES.id, STAMPS.id],
    );
    expect(back.map((r) => r.title)).toEqual(["Buy stamps", "Plan the party", "Send the invites"]);
    await expect.element(rowOf(PARTY.id)).toBeInTheDocument();
  });

  test("a reader's rows have none", async () => {
    await open(`${LIST}?who=everyone`, "viewer");
    await expect.element(rowOf(PARTY.id)).toBeInTheDocument();
    await expect.element(rowOf(EYES.id)).toBeInTheDocument();
    expect(document.querySelectorAll('main button[aria-label^="Actions for"]')).toHaveLength(0);
    expect(document.querySelectorAll("main [data-todo-actions]")).toHaveLength(0);
  });
});

describe("Manage tags from a row", () => {
  test("opens the tag picker for that todo", async () => {
    await open();
    await openMenu("Sort the batteries");
    await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
    await expect.element(page.getByRole("dialog", { name: "Tags: Sort the batteries" })).toBeVisible();
  });
});

describe("Edit from a row", () => {
  test("on the Planner's Todos tab: the sheet opens over the tab, and Cancel comes back to it", async () => {
    const device = await open(PLANNER);
    await userEvent.click(
      page
        .getByRole("navigation", { name: "Upcoming, past, todos or tags" })
        .getByRole("link", { name: "Todos" }),
    );
    await expect.element(menuOf("Sort the batteries")).toBeVisible();
    const tab = device.location();
    await openMenu("Sort the batteries");
    await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
    await expect.element(page.getByRole("dialog", { name: "Edit todo" })).toBeInTheDocument();
    expect(device.location()).toMatch(new RegExp(`^${LIST}/${BATTERIES.id}/edit`));
    // The list stays under the sheet.
    await expect.element(rowOf(PARTY.id)).toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(() => device.location()).toBe(tab);
    await expect.element(page.getByRole("dialog", { name: "Edit todo" })).not.toBeInTheDocument();
    await expect.element(rowOf(BATTERIES.id)).toBeInTheDocument();
  });
});
