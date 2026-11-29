import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, hoursAgo, recordTag, tag, todo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { completeTodo, removeTodo } from "~/lib/todos/todos.sync";
import * as todoRoute from "./route";
import * as editSheet from "../todos/edit/route";
import * as todosRoute from "../todos/route";

// The todo page's Subtasks band: the live subtasks as the shared tree, children
// and grandchildren nested, with their ticks and progress, writers' adds (a
// child from the field, a grandchild from a child's row; gone at the depth
// limit and on a repeating todo), the parent left open by its last subtask,
// and a subtask's "Part of" link up; a parent's tick and Mark done waiting
// on its subtasks, the delete toast's count and the edit form's Repeat.
// The tree rules themselves are
// todoSubtasks.sync's and todoTree's tests. Each row shows its tags from
// the tree's one tags query and tags from the row.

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
const band = () => page.getByRole("region", { name: "Subtasks" });
const tree = () => band().getByCss("[data-todo-tree]");
const rowOf = (todoId: string) => getByCss(`[data-todo="${todoId}"]`);
const ADD = () => page.getByRole("button", { name: "Add subtask", exact: true });
const PROGRESS = () => getByCss("[data-subtask-progress]");
const badge = () => document.querySelector("main header [data-todo-badge]")?.textContent?.trim() ?? null;

describe("the Subtasks band", () => {
  test("shows the tree: children and grandchildren nested, each level indented", async () => {
    await open(TOP_FIELDS.id);
    await expect.element(rowOf(TAPE.id)).toBeInTheDocument();
    const levelOf = (todoId: string) =>
      rowOf(todoId).element().closest("[data-todo-level]")?.getAttribute("data-todo-level");
    // The page's todo is level 1, so its children are level 2 and theirs level 3.
    expect(levelOf(PACK.id)).toBe("2");
    expect(levelOf(LABEL.id)).toBe("2");
    expect(levelOf(TAPE.id)).toBe("3");
    // The grandchild sits in its parent's item, below its row.
    expect(rowOf(PACK.id).element().parentElement?.contains(rowOf(TAPE.id).element())).toBe(true);
    const left = (todoId: string) =>
      rowOf(todoId).element().querySelector("[data-todo-title]")!.getBoundingClientRect().left;
    expect(left(PACK.id)).toBe(left(LABEL.id));
    expect(left(PACK.id)).toBeLessThan(left(TAPE.id));
    // The band's own tree, not a list of its own.
    expect(document.querySelectorAll("[data-subtask]")).toHaveLength(0);
  });

  test("a writer adds a grandchild from a child's row", async () => {
    const device = await open(TOP_FIELDS.id);
    await expect.element(rowOf(PACK.id)).toBeInTheDocument();
    // A grandchild may take none: the deepest level.
    expect(rowOf(TAPE.id).element().querySelector("[data-todo-quick-add]")).toBeNull();

    await userEvent.click(rowOf(PACK.id).getByRole("button", { name: "Add subtask to Pack the kitchen" }));
    const field = rowOf(PACK.id).getByRole("textbox", { name: "New subtask" });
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
    await expect.element(PROGRESS()).toHaveTextContent("0 of 2 done");
  });

  test("a writer adds a subtask inline and it shows in the band", async () => {
    const device = await open(TOP_FIELDS.id);
    await expect.element(heading("Get ready for the move")).toBeInTheDocument();
    await expect.element(PROGRESS()).toHaveTextContent("0 of 2 done");
    // The shared quick add, in its full form.
    await expect.element(band().getByCss('[data-todo-quick-add="full"]')).toBeInTheDocument();

    await userEvent.fill(page.getByRole("textbox", { name: "New subtask" }), "Book the van");
    await userEvent.click(ADD());
    await expect.element(tree().getByRole("link", { name: "Book the van" })).toBeInTheDocument();
    await expect.element(PROGRESS()).toHaveTextContent("0 of 3 done");
    await expect.element(page.getByRole("textbox", { name: "New subtask" })).toHaveValue("");
    const [row] = await device.query<{ parent_id: string }>("SELECT parent_id FROM todo WHERE title = ?", [
      "Book the van",
    ]);
    expect(row?.parent_id).toBe(TOP.id);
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
const CAKE = todo({ id: id(30), title: "Order the cake" });
const party = () => [
  PARTY,
  INVITES,
  HALL,
  card(1, "Write the cards", true),
  card(2, "Buy stamps", true),
  LAST_CARD,
  CAKE,
];

const openParty = (todoId: string) =>
  renderWithDevice({ route: ROUTES, url: pageOf(todoId), role: "caretaker", fixtures: party() });

describe("a parent's tick", () => {
  test("waits on an open subtask with its n of m, and turns once all are done; a plain tick is as before", async () => {
    const device = await openParty(PARTY.id);
    await expect.element(heading("Plan the party")).toBeInTheDocument();
    const list = tree();
    const invites = list.getByRole("checkbox", { name: "“Send the invites”: 2 of 3 subtasks done" });
    await expect.element(invites).toBeDisabled();
    await expect.element(rowOf(INVITES.id).getByCss("[data-todo-progress]")).toHaveTextContent("2 of 3 done");

    const hall = list.getByRole("checkbox", { name: "Mark “Book the hall” done" });
    await expect.element(hall).toBeEnabled();
    expect(rowOf(HALL.id).element().querySelector("[data-todo-progress]")).toBeNull();

    expect((await completeTodo(device.db, LAST_CARD.id)).ok).toBe(true);
    await device.settle();
    // Its subtasks all done, it stays open and its tick is ready.
    const ready = list.getByRole("checkbox", { name: "Mark “Send the invites” done" });
    await expect.element(ready).toBeEnabled();
    await expect.element(ready).not.toBeChecked();
    await expect.element(rowOf(INVITES.id).getByCss("[data-todo-progress]")).toHaveTextContent("3 of 3 done");
  });

  test("the page's Mark done waits too, and its last subtask's tick makes it ready", async () => {
    await openParty(INVITES.id);
    await expect.element(heading("Send the invites")).toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Mark “Send the invites” done" })).toBeDisabled();
    await expect
      .poll(() => document.querySelector("[data-completion-progress]")?.textContent)
      .toContain("2 of 3");

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Post the last card” done" }));
    await expect.element(page.getByRole("button", { name: "Mark “Send the invites” done" })).toBeEnabled();
    await expect.element(getByCss("[data-completion-progress]")).not.toBeInTheDocument();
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
    await deleteFromPage("Plan the party", "Deleted: Plan the party and 5 subtasks");
  });

  test("a subtask with its own counts its own", async () => {
    await openParty(INVITES.id);
    await deleteFromPage("Send the invites", "Deleted: Send the invites and 3 subtasks");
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

  test("shows on a plain todo", async () => {
    expect(await repeatOf(CAKE.id)).not.toBeNull();
  });
});

describe("the Subtasks band's tags", () => {
  test("rows show their tags, and a writer tags a subtask from its row and sees the chip", async () => {
    const URGENT = tag("Urgent");
    const device = await open(TOP_FIELDS.id, "caretaker", [
      ...world(),
      URGENT,
      recordTag(URGENT.id, PACK.id, "todoId"),
    ]);
    const chipsOf = (todoId: string) =>
      [...document.querySelectorAll(`[data-todo="${todoId}"] [data-tag-chip]`)]
        .map((c) => c.textContent?.trim())
        .join(",");
    await expect.poll(() => chipsOf(PACK.id)).toBe("Urgent");
    expect(chipsOf(LABEL.id)).toBe("");

    await userEvent.click(rowOf(LABEL.id).getByRole("button", { name: "Add tag" }));
    await expect.element(page.getByCss("[data-tag-picker]")).toBeInTheDocument();
    await userEvent.click(page.getByRole("checkbox", { name: "Urgent" }));
    await device.settle();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => chipsOf(LABEL.id)).toBe("Urgent");
    expect(device.location()).toBe(pageOf(TOP_FIELDS.id));
  });
});
