import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, hoursAgo, recordTag, tag, todo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { removeTodo } from "~/lib/todos/todos.sync";
import { clearTodoUndo, todoUndoLabel } from "~/lib/todos/todoUndo";
import * as todoRoute from "./route";
import * as editSheet from "../todos/edit/route";
import * as todosRoute from "../todos/route";

// The todo page's Subtasks band: the live subtasks as the shared tree, children
// and grandchildren nested, with their ticks and progress, writers' adds (a
// child from the field, a grandchild from a child's ⋯; gone at the depth
// limit and on a repeating todo), the parent left open by its last subtask,
// and a subtask's "Part of" link up; a parent's tick and Mark done ticking
// its open subtasks too (or waiting on them, for a viewer who may not tick
// them all), the delete toast's count and the edit form's Repeat.
// The tree rules themselves are
// todoSubtasks.sync's and todoTree's tests. Each row shows its tags from
// the tree's one tags query and tags from its ⋯'s Manage tags.

const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: todosRoute },
  { path: `${BASE}/:todoId`, module: todoRoute },
];
const pageOf = (id: string) => `/app/groups/${TEST_GROUP.id}/todos/${id}`;
const id = (n: number) => `6b1d8f32-0e4c-4d7a-9f23-8c5e4d3b${String(n).padStart(4, "0")}`;

const SAM_ID = id(1);
const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });
const TOP_FIELDS = { id: id(10), title: "Get ready for the move" };
const PACK_FIELDS = {
  id: id(11),
  title: "Pack the kitchen",
  parentId: id(10),
  assigneeId: SAM_ID,
  createdAt: hoursAgo(30),
};
const LABEL_FIELDS = {
  id: id(12),
  title: "Label the boxes",
  parentId: id(10),
  assigneeId: TEST_USER.id,
  createdAt: hoursAgo(20),
};
const TOP = todo(TOP_FIELDS);
const PACK = todo(PACK_FIELDS);
const LABEL = todo(LABEL_FIELDS);
const TAPE = todo({ id: id(13), title: "Buy tape", parentId: PACK_FIELDS.id });
const WEEKLY_ID = id(14);
const WEEKLY = todo({
  id: WEEKLY_ID,
  title: "Put the bins out",
  dueOn: "2027-06-14",
  repeatRule: "FREQ=WEEKLY",
  repeatStartsOn: "2027-06-14",
  repeatId: WEEKLY_ID,
});
const world = () => [SAM, TOP, PACK, LABEL, TAPE, WEEKLY];

const open = (todoId: string, role: GroupRole = "caretaker", fixtures = world()) =>
  renderWithDevice({ route: ROUTES, url: pageOf(todoId), role, fixtures });

const heading = (name: string) => page.getByRole("heading", { name, level: 1 });
const band = () => page.getByRole("region", { name: "Steps" });
const tree = () => band().getByCss("[data-todo-tree]");
const rowOf = (todoId: string) => getByCss(`[data-todo="${todoId}"]`);
const ADD = () => page.getByRole("button", { name: "Add step", exact: true });
const PROGRESS = () => getByCss("[data-subtask-progress]");
afterEach(() => {
  vi.restoreAllMocks();
  clearTodoUndo();
});

const badge = () => document.querySelector("main header [data-todo-badge]")?.textContent?.trim() ?? null;

describe("the Subtasks band", () => {
  test("a writer adds a subtask inline, and a grandchild from a child's row, nested in the band; rows show their tags and a writer tags a subtask from its row", async () => {
    const URGENT = tag("Urgent");
    const device = await open(TOP_FIELDS.id, "caretaker", [
      ...world(),
      URGENT,
      recordTag(URGENT.id, PACK.id, "todoId"),
    ]);
    await expect.element(heading("Get ready for the move")).toBeInTheDocument();
    await expect.element(PROGRESS()).toHaveTextContent("0 of 2 done");
    // The shared quick add, in its full form.
    await expect.element(band().getByCss('[data-todo-quick-add="full"]')).toBeInTheDocument();

    await userEvent.fill(page.getByRole("textbox", { name: "New step" }), "Book the van");
    await userEvent.click(ADD());
    await expect.element(tree().getByRole("link", { name: "Book the van" })).toBeInTheDocument();
    await expect.element(PROGRESS()).toHaveTextContent("0 of 3 done");
    await expect.element(page.getByRole("textbox", { name: "New step" })).toHaveValue("");
    const [top] = await device.query<{ parent_id: string }>("SELECT parent_id FROM todo WHERE title = ?", [
      "Book the van",
    ]);
    expect(top?.parent_id).toBe(TOP.id);

    // A child's row adds a grandchild from its ⋯ (a grandchild's ⋯ offers none: the deepest level).
    await userEvent.click(page.getByRole("button", { name: "Actions for Pack the kitchen", exact: true }));
    await userEvent.click(page.getByRole("menuitem", { name: "Add step" }));
    // It opens as the last of the child's steps (B-2385).
    const field = getByCss(`li:has(> [data-todo="${PACK.id}"]) > ul > [data-todo-new-step]`).getByRole(
      "textbox",
      { name: "New step" },
    );
    await expect.element(field).toHaveFocus();
    await userEvent.fill(field, "Wrap the plates");
    await userEvent.keyboard("{Enter}");
    await expect.element(field).toHaveValue("");
    const [row] = await device.query<{ id: string; parent_id: string }>(
      "SELECT id, parent_id FROM todo WHERE title = ?",
      ["Wrap the plates"],
    );
    expect(row?.parent_id).toBe(PACK.id);
    const added = row?.id ?? "";
    await expect.element(rowOf(added)).toBeInTheDocument();
    expect(rowOf(PACK.id).element().parentElement?.contains(rowOf(added).element())).toBe(true);
    // Its own children: the band's count is still the todo's own.
    await expect.element(PROGRESS()).toHaveTextContent("0 of 3 done");

    const chipsOf = (todoId: string) =>
      [...document.querySelectorAll(`[data-todo="${todoId}"] [data-tag-chip]`)]
        .map((c) => c.textContent?.trim())
        .join(",");
    await expect.poll(() => chipsOf(PACK.id)).toBe("Urgent");
    expect(chipsOf(LABEL.id)).toBe("");
    await userEvent.click(page.getByRole("button", { name: "Actions for Label the boxes", exact: true }));
    await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
    await expect.element(page.getByCss("[data-tag-picker]")).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: "Urgent" }));
    await device.settle();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => chipsOf(LABEL.id)).toBe("Urgent");
    expect(device.location()).toBe(pageOf(TOP_FIELDS.id));
  });

  test("the add is gone at the third level and on a repeating todo", async () => {
    await open(PACK_FIELDS.id);
    await expect.element(heading("Pack the kitchen")).toBeInTheDocument();
    await expect.element(ADD()).toBeInTheDocument();

    await userEvent.click(tree().getByRole("link", { name: "Buy tape" }));
    await expect.element(heading("Buy tape")).toBeInTheDocument();
    await expect.element(ADD()).not.toBeInTheDocument();
    // No subtasks and no add: no band.
    await expect.element(band()).not.toBeInTheDocument();
  });

  test("a repeating todo takes no subtasks: no band", async () => {
    await open(WEEKLY_ID);
    await expect.element(heading("Put the bins out")).toBeInTheDocument();
    await expect.element(band()).not.toBeInTheDocument();
  });

  test("a viewer sees the band and ticks only their own subtask", async () => {
    await open(TOP_FIELDS.id, "viewer");
    await expect.element(heading("Get ready for the move")).toBeInTheDocument();
    const list = tree();
    await expect.element(list.getByRole("link", { name: "Pack the kitchen" })).toBeInTheDocument();
    await expect.element(list.getByRole("link", { name: "Label the boxes" })).toBeInTheDocument();
    expect(list.getByRole("checkbox").all()).toHaveLength(1);
    await expect.element(list.getByRole("link", { name: "Buy tape" })).toBeInTheDocument();
    // Neither add: no field, and no row's quick add.
    await expect.element(ADD()).not.toBeInTheDocument();
    expect(document.querySelectorAll("[data-todo-quick-add]")).toHaveLength(0);

    await userEvent.click(list.getByRole("checkbox", { name: "Mark “Label the boxes” done" }));
    await expect.element(PROGRESS()).toHaveTextContent("1 of 2 done");
    await expect
      .element(
        page
          .getByRole("alertdialog", { name: "Done: Label the boxes" })
          .getByRole("button", { name: "Undo" }),
      )
      .toBeInTheDocument();
  });

  test("ticking the last open subtask leaves the parent open; the toast's Mark done ticks it", async () => {
    const packed = todo({ ...PACK_FIELDS, doneAt: hoursAgo(1), doneBy: SAM_ID });
    await open(TOP_FIELDS.id, "caretaker", [SAM, TOP, packed, LABEL]);
    await expect.element(PROGRESS()).toHaveTextContent("1 of 2 done");
    expect(badge()).toBeNull();

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Label the boxes” done" }));
    await expect.element(PROGRESS()).toHaveTextContent("2 of 2 done");
    const toast = page.getByRole("alertdialog", {
      name: "Done: Label the boxes. Mark “Get ready for the move” done too?",
    });
    await expect.element(toast).toBeVisible();
    expect(badge()).toBeNull();
    await expect
      .element(page.getByRole("button", { name: "Mark “Get ready for the move” done" }))
      .toBeEnabled();

    await userEvent.click(toast.getByRole("button", { name: "Mark done" }));
    await expect.poll(badge).toBe("Done");
    await expect.element(page.getByRole("button", { name: "Reopen “Get ready for the move”" })).toBeVisible();
  });
});

describe("a subtask's page", () => {
  test("links to its parent", async () => {
    const device = await open(LABEL_FIELDS.id, "viewer");
    await expect.element(heading("Label the boxes")).toBeInTheDocument();
    const up = getByCss("[data-todo-parent]");
    await expect.element(up).toHaveTextContent("Part of Get ready for the move");
    await userEvent.click(up.getByRole("link", { name: "Get ready for the move" }));
    await expect.element(heading("Get ready for the move")).toBeInTheDocument();
    expect(device.location()).toBe(pageOf(TOP_FIELDS.id));
    await expect.element(getByCss("[data-todo-parent]")).not.toBeInTheDocument();
  });

  test("its parent deleted while it's open: the page says it's deleted", async () => {
    const device = await open(LABEL_FIELDS.id);
    await expect.element(heading("Label the boxes")).toBeInTheDocument();
    expect((await removeTodo(device.db, TOP_FIELDS.id)).ok).toBe(true);
    await device.settle();
    await expect.element(getByCss("[data-todo-deleted]")).toBeVisible();
  });

  test("a deleted parent's subtask is a 404 like any deleted todo", async () => {
    await open(LABEL_FIELDS.id, "caretaker", [
      todo({ ...TOP_FIELDS, deletedAt: at() }),
      todo({ ...LABEL_FIELDS, deletedAt: at() }),
    ]);
    await expect.element(page.getByRole("heading", { name: "Not found" })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/Label the boxes/);
  });
});

// A party to plan: "Send the invites" has two of three done; "Book the hall" has none of its own.
const PARTY = todo({ id: id(20), title: "Plan the party" });
const INVITES = todo({ id: id(21), title: "Send the invites", parentId: id(20), createdAt: hoursAgo(30) });
const HALL = todo({ id: id(22), title: "Book the hall", parentId: id(20), createdAt: hoursAgo(20) });
const card = (n: number, title: string, done: boolean) =>
  todo({
    id: id(22 + n),
    title,
    parentId: id(21),
    createdAt: hoursAgo(10 - n),
    ...(done ? { doneAt: hoursAgo(2), doneBy: TEST_USER.id } : {}),
  });
const LAST_CARD = card(3, "Post the last card", false);
const party = () => [
  PARTY,
  INVITES,
  HALL,
  card(1, "Write the cards", true),
  card(2, "Buy stamps", true),
  LAST_CARD,
];

const openParty = (todoId: string) =>
  renderWithDevice({ route: ROUTES, url: pageOf(todoId), role: "caretaker", fixtures: party() });

describe("a parent's tick", () => {
  /** The toast that names `count` ticked todos, with its Undo. */
  const ticksToast = (count: number) =>
    page.getByRole("alertdialog", {
      name: todoUndoLabel(Array.from({ length: count }, (_, n) => ({ todoId: String(n), title: "" }))),
    });
  type Device = Awaited<ReturnType<typeof openParty>>;
  const doneOf = async (device: Device, ids: readonly string[]) =>
    (
      await device.query<{ id: string; done_at: string | null }>(
        `SELECT id, done_at FROM todo WHERE id IN (${ids.map(() => "?").join(", ")}) ORDER BY id`,
        [...ids],
      )
    ).map((r) => !!r.done_at);

  test("a writer's tick of a parent, or the page's Mark done, ticks its open subtasks too, in one toast whose Undo reopens them all", async () => {
    const device = await openParty(PARTY.id);
    await expect.element(heading("Plan the party")).toBeInTheDocument();
    const invites = tree().getByRole("checkbox", { name: "Mark “Send the invites” done" });
    await expect.element(invites).toBeEnabled();
    await expect.element(rowOf(INVITES.id).getByCss("[data-todo-progress]")).toHaveTextContent("2 of 3 done");
    expect(rowOf(INVITES.id).element().querySelector("[data-tick-progress]")).toBeNull();

    await userEvent.click(invites);
    await expect.element(ticksToast(2)).toBeVisible();
    expect(await doneOf(device, [INVITES.id, LAST_CARD.id])).toEqual([true, true]);

    await userEvent.click(ticksToast(2).getByRole("button", { name: "Undo" }));
    await expect.poll(() => doneOf(device, [INVITES.id, LAST_CARD.id])).toEqual([false, false]);
    await device.settle();
    await expect.element(rowOf(INVITES.id).getByCss("[data-todo-progress]")).toHaveTextContent("2 of 3 done");

    // Then the page's Mark done ticks every open subtask, two levels down; Undo reopens them all.
    const markDone = page.getByRole("button", { name: "Mark “Plan the party” done" });
    await expect.element(markDone).toBeEnabled();
    expect(document.querySelector("[data-completion-progress]")).toBeNull();

    await userEvent.click(markDone);
    const all = [PARTY.id, INVITES.id, HALL.id, LAST_CARD.id];
    await expect.element(ticksToast(4)).toBeVisible();
    expect(await doneOf(device, all)).toEqual([true, true, true, true]);
    await expect.poll(badge).toBe("Done");

    await userEvent.click(ticksToast(4).getByRole("button", { name: "Undo" }));
    await expect.poll(() => doneOf(device, all)).toEqual([false, false, false, false]);
    await expect.element(page.getByRole("button", { name: "Mark “Plan the party” done" })).toBeEnabled();
    await device.settle();
  });

  test("the page's Reopen right after its Mark done is its Undo: the steps it ticked reopen too, the toast goes (B-2471)", async () => {
    const device = await openParty(PARTY.id);
    await expect.element(heading("Plan the party")).toBeInTheDocument();
    const markDone = page.getByRole("button", { name: "Mark “Plan the party” done" });
    await expect.element(markDone).toBeEnabled();
    await userEvent.click(markDone);
    const all = [PARTY.id, INVITES.id, HALL.id, LAST_CARD.id];
    await expect.element(ticksToast(4)).toBeVisible();
    expect(await doneOf(device, all)).toEqual([true, true, true, true]);

    await userEvent.click(page.getByRole("button", { name: "Reopen “Plan the party”" }));
    await expect.poll(() => doneOf(device, all)).toEqual([false, false, false, false]);
    await expect.element(ticksToast(4)).not.toBeInTheDocument();
    await device.settle();
  });

  const ALL = [PARTY.id, INVITES.id, HALL.id, LAST_CARD.id];
  const MARK_DONE = () => page.getByRole("button", { name: "Mark “Plan the party” done" });
  const REOPEN = () => page.getByRole("button", { name: "Reopen “Plan the party”" });
  /** Mark the party done with its three open steps. */
  const markPartyDone = async (device: Device) => {
    await expect.element(MARK_DONE()).toBeEnabled();
    await userEvent.click(MARK_DONE());
    await expect.element(REOPEN()).toBeEnabled();
    await device.settle();
    expect(await doneOf(device, ALL)).toEqual([true, true, true, true]);
  };
  /** The local writes whose place, from 1, is in `failing` throw. */
  const failWrites = (device: Device, failing: readonly number[]) => {
    // The hook logs what it caught; keep the expected error out of the output.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { drizzle } = device.db;
    const transaction = drizzle.transaction.bind(drizzle);
    let n = 0;
    return vi
      .spyOn(drizzle, "transaction")
      .mockImplementation((...args) =>
        failing.includes(++n) ? Promise.reject(new Error("disk I/O error")) : transaction(...args),
      );
  };

  test("undone from its toast, then ticked again elsewhere: the page's Reopen reopens just the todo, not a step someone else ticked since (B-2499)", async () => {
    const device = await openParty(PARTY.id);
    await markPartyDone(device);
    const [tickedAt] = await device.query<{ done_at: string }>("SELECT done_at FROM todo WHERE id = ?", [
      PARTY.id,
    ]);
    await userEvent.click(ticksToast(4).getByRole("button", { name: "Undo" }));
    await expect.poll(() => doneOf(device, ALL)).toEqual([false, false, false, false]);

    // Sam ticks a step; this member ticks the other step and the party on another device.
    const later = new Date(Date.parse(tickedAt?.done_at ?? "") + 60_000).toISOString();
    const tickedElsewhere = (f: typeof PARTY, by: string) => ({
      ...f,
      row: { ...f.row, done_at: later, done_by: by },
    });
    await device.sync([
      SAM,
      tickedElsewhere(HALL, SAM_ID),
      tickedElsewhere(INVITES, TEST_USER.id),
      tickedElsewhere(LAST_CARD, TEST_USER.id),
      tickedElsewhere(PARTY, TEST_USER.id),
    ]);
    await expect.element(REOPEN()).toBeEnabled();
    await userEvent.click(REOPEN());
    await expect.element(MARK_DONE()).toBeInTheDocument();
    await device.settle();
    expect(await doneOf(device, ALL)).toEqual([false, true, true, true]);
  });

  test("a Reopen that fails can be pressed again: the steps reopen too, with the tick's Undo long gone (B-2499)", async () => {
    const device = await openParty(PARTY.id);
    await markPartyDone(device);
    clearTodoUndo();
    const writes = failWrites(device, [1, 2, 3, 4]);
    await userEvent.click(REOPEN());
    await expect.element(getByCss("[data-todo-status]").getByRole("alert")).toBeVisible();
    expect(await doneOf(device, ALL)).toEqual([true, true, true, true]);
    writes.mockRestore();

    await userEvent.click(REOPEN());
    await expect.poll(() => doneOf(device, ALL)).toEqual([false, false, false, false]);
    await device.settle();
  });

  test("a Reopen that fails in part: its toast counts the step still done, and the todo's next Reopen reopens that step too (B-2499)", async () => {
    const device = await openParty(PARTY.id);
    await markPartyDone(device);
    // The party reopens first, its deepest step last: only that one fails.
    const writes = failWrites(device, [4]);
    await userEvent.click(REOPEN());
    await expect.element(getByCss("[data-todo-status]").getByRole("alert")).toBeVisible();
    expect(await doneOf(device, ALL)).toEqual([false, false, false, true]);
    await expect
      .element(page.getByRole("alertdialog", { name: "Done: Post the last card", exact: true }))
      .toBeInTheDocument();
    writes.mockRestore();

    await markPartyDone(device);
    await userEvent.click(REOPEN());
    await expect.poll(() => doneOf(device, ALL)).toEqual([false, false, false, false]);
    await device.settle();
  });

  const MINE = { assigneeId: TEST_USER.id };
  const MY_TOP = todo({ ...TOP_FIELDS, ...MINE });

  test("a viewer's own parent with someone else's open subtask waits, with its n of m", async () => {
    await open(TOP_FIELDS.id, "viewer", [SAM, MY_TOP, PACK, LABEL]);
    await expect.element(heading("Get ready for the move")).toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Mark “Get ready for the move” done" }))
      .toBeDisabled();
    await expect
      .poll(() => document.querySelector("[data-completion-progress]")?.textContent)
      .toContain("0 of 2");
  });

  test("a viewer whose every open subtask is theirs ticks the parent and them", async () => {
    const packed = todo({ ...PACK_FIELDS, doneAt: hoursAgo(1), doneBy: SAM_ID });
    const device = await open(TOP_FIELDS.id, "viewer", [SAM, MY_TOP, packed, LABEL]);
    const markDone = page.getByRole("button", { name: "Mark “Get ready for the move” done" });
    await expect.element(markDone).toBeEnabled();

    await userEvent.click(markDone);
    await expect.element(ticksToast(2)).toBeVisible();
    await expect.poll(badge).toBe("Done");
    const rows = await device.query<{ done_by: string | null }>(
      "SELECT done_by FROM todo WHERE id IN (?, ?) ORDER BY id",
      [TOP_FIELDS.id, LABEL_FIELDS.id],
    );
    expect(rows.map((r) => r.done_by)).toEqual([TEST_USER.id, TEST_USER.id]);
    await device.settle();
  });
});

describe("deleting a parent", () => {
  /** Delete from the page's ⋯: at once, no confirm; the toast says what went. */
  const deleteFromPage = async (title: string, toast: string) => {
    await expect.element(heading(title)).toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: `Actions for ${title}` }));
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    await expect.element(page.getByRole("alertdialog", { name: toast })).toBeVisible();
    expect(document.querySelector("dialog[open]")).toBeNull();
  };

  test("the toast names every subtask that went with it", async () => {
    await openParty(PARTY.id);
    // Its two subtasks and the invites' three.
    await deleteFromPage("Plan the party", "Deleted: Plan the party and 5 steps");
  });

  test("opened from its own step's page, which went with it, it leaves for the list (B-2499)", async () => {
    const device = await openParty(HALL.id);
    await userEvent.click(getByCss("[data-todo-parent]").getByRole("link", { name: "Plan the party" }));
    await deleteFromPage("Plan the party", "Deleted: Plan the party and 5 steps");
    await expect.poll(() => device.location()).toBe(`/app/groups/${TEST_GROUP.id}/todos`);
  });

  test("a step opened from its parent's page goes back to it", async () => {
    const device = await openParty(PARTY.id);
    await userEvent.click(tree().getByRole("link", { name: "Book the hall" }));
    await deleteFromPage("Book the hall", "Deleted: Book the hall");
    await expect.poll(() => device.location()).toBe(pageOf(PARTY.id));
  });

  test("a todo with no subtasks names none", async () => {
    await openParty(HALL.id);
    await deleteFromPage("Book the hall", "Deleted: Book the hall");
  });
});

describe("the edit form's Repeat", () => {
  const EDIT_ROUTES: DeviceRoute[] = [
    { path: BASE, module: todosRoute, children: [{ path: `${BASE}/:todoId/edit`, module: editSheet }] },
  ];
  const repeatOf = async (todoId: string) => {
    await renderWithDevice({
      route: EDIT_ROUTES,
      url: `${pageOf(todoId)}/edit`,
      role: "caretaker",
      fixtures: party(),
    });
    await expect.element(page.getByRole("textbox", { name: "Todo" })).toBeVisible();
    return document.querySelector("[data-todo-form] [data-todo-repeat]");
  };

  test("is gone on a subtask", async () => {
    expect(await repeatOf(LAST_CARD.id)).toBeNull();
  });

  test("is gone on a todo with subtasks", async () => {
    expect(await repeatOf(PARTY.id)).toBeNull();
  });
});
