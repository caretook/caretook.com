import type { GroupRole } from "../../../test/fixtures";
import type { LocalTodo } from "~/lib/todos/todos.sync";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT, TEST_TIME_ZONE, TEST_USER } from "../../../test/fixtures";
import { getByCss } from "../../../test/locators";
import { TodoTree } from "./TodoTree";
import { todoTrees } from "~/lib/todos/todoTreeView";

// The shared tree: nested rows, a level per list
// indented to the row's text, done children struck in place, context
// ancestors dimmed, and with `adding` Add subtask in the ⋯ of each `list`
// row that may take a subtask (a `card` keeps its inline button). Fictional todos.

const id = (n: number) => `6a1c9e42-3b7d-4e5f-8a20-7c4d1f3b${String(n).padStart(4, "0")}`;
const MOVE = id(1);
const PACK = id(2);
const TAPE = id(3);
const LABELS = id(4);
const MOVERS = id(5);
const at = new Date().toISOString();

const todo = (todoId: string, title: string, v: Partial<LocalTodo> = {}): LocalTodo => ({
  id: todoId,
  groupId: TEST_GROUP.id,
  recipientId: TEST_RECIPIENT.id,
  title,
  assigneeId: null,
  assigneeName: null,
  dueOn: null,
  dueTime: null,
  doneAt: null,
  doneBy: null,
  providerId: null,
  medicationId: null,
  deletedAt: null,
  createdAt: at,
  updatedAt: at,
  createdBy: TEST_USER.id,
  updatedBy: TEST_USER.id,
  via: null,
  repeatRule: null,
  repeatStartsOn: null,
  repeatId: null,
  parentId: null,
  claimed: false,
  ...v,
});

const TODOS = [
  todo(MOVE, "Get ready for the move"),
  todo(PACK, "Pack the kitchen", { parentId: MOVE }),
  todo(TAPE, "Buy packing tape", { parentId: PACK }),
  todo(LABELS, "Print box labels", { parentId: PACK, doneAt: at, doneBy: TEST_USER.id }),
  todo(MOVERS, "Book the movers", { parentId: MOVE }),
];

type Options = {
  adding?: boolean;
  role?: GroupRole;
  matches?: (t: LocalTodo) => boolean;
  look?: "list" | "card";
};
const show = ({ adding = false, role = "caretaker", matches, look }: Options = {}) =>
  renderWithDevice({
    element: (
      <TodoTree
        trees={todoTrees(TODOS, { now: Date.now(), timeZone: TEST_TIME_ZONE, matches })}
        adding={adding}
        look={look}
        nameOf={() => "Sam Okafor"}
        now={Date.now()}
        timeZone={TEST_TIME_ZONE}
        onTick={() => undefined}
        busy={false}
      />
    ),
    url: `/app/groups/${TEST_GROUP.id}/todos`,
    role,
  });

const rowOf = (todoId: string) => getByCss(`[data-todo="${todoId}"]`);
const addButtons = () => [...document.querySelectorAll("[data-todo-quick-add] button")];
const menuItems = async (title: string) => {
  await userEvent.click(page.getByRole("button", { name: `Actions for ${title}`, exact: true }));
  await expect.element(page.getByRole("menu")).toBeVisible();
  const items = [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  return items;
};

describe("the todo tree", () => {
  test("lists a context ancestor with the match under it, and nothing else; adds nothing without adding", async () => {
    await show({ matches: (t) => t.id === TAPE });
    for (const shown of [MOVE, PACK, TAPE]) await expect.element(rowOf(shown)).toBeInTheDocument();
    expect(document.querySelector(`[data-todo="${MOVERS}"]`)).toBeNull();
    expect(document.querySelector(`[data-todo="${LABELS}"]`)).toBeNull();
    expect(addButtons()).toHaveLength(0);
  });

  test("with adding, a writer's list rows offer Add subtask in the ⋯ where one may go, and no inline button; a card keeps its", async () => {
    const { screen } = await show({ adding: true });
    await expect.element(rowOf(MOVE)).toBeVisible();
    expect(addButtons()).toHaveLength(0);
    expect(await menuItems("Pack the kitchen")).toContain("Add subtask");
    // The third level is the deepest: no subtask goes under it.
    expect(await menuItems("Buy packing tape")).not.toContain("Add subtask");
    await screen.unmount();

    // A card (the Planner's top row) keeps its inline button; the steps under it are list rows.
    await show({ adding: true, look: "card" });
    await expect
      .element(rowOf(MOVE).getByRole("button", { name: "Add subtask to Get ready for the move" }))
      .toBeVisible();
    expect(addButtons()).toHaveLength(1);
  });

  test("with adding, a context row gets no ⋯", async () => {
    await show({ adding: true, matches: (t) => t.id === PACK });
    await expect.element(rowOf(PACK)).toBeVisible();
    expect(rowOf(MOVE).element().querySelector("[data-todo-menu]")).toBeNull();
    expect(await menuItems("Pack the kitchen")).toContain("Add subtask");
  });

  test("with adding, a viewer gets no quick add and no ⋯", async () => {
    await show({ adding: true, role: "viewer" });
    await expect.element(rowOf(MOVE)).toBeInTheDocument();
    expect(addButtons()).toHaveLength(0);
    expect(document.querySelector("[data-todo-menu]")).toBeNull();
  });
});
