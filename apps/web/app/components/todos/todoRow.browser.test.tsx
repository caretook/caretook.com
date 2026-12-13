import type { LocalTodo } from "~/lib/todos/todos.sync";

import type { TodoRowLook } from "./TodoRow";
import type { ReactNode } from "react";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { Profiler, useState } from "react";
import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT, TEST_TIME_ZONE, TEST_USER } from "../../../test/fixtures";
import { waitUntil } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { TodoQuickAdd } from "./TodoQuickAdd";
import { TodoRow } from "./TodoRow";

// The shared row's looks: `context`, an ancestor
// shown only to place a branch, is dimmed, has no tick and links to its
// todo. The `list` look is the Todos tests' (routes/app/groups/todos). A
// card's add-subtask button sits at the end of the title's line (B-980).

const ID = "5d3f8b29-0e4c-4a72-9f16-3b8cad2e0001";
const at = new Date().toISOString();
const MOVE: LocalTodo = {
  id: ID,
  groupId: TEST_GROUP.id,
  recipientId: TEST_RECIPIENT.id,
  title: "Get ready for the move",
  assigneeId: TEST_USER.id,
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
};

const show = (look: TodoRowLook, addSubtask?: ReactNode, todo: LocalTodo = MOVE) =>
  renderWithDevice({
    element: (
      <ul>
        <TodoRow
          todo={todo}
          look={look}
          addSubtask={addSubtask}
          nameOf={() => "Sam Okafor"}
          now={Date.now()}
          timeZone={TEST_TIME_ZONE}
          onTick={() => undefined}
          busy={false}
        />
      </ul>
    ),
    url: `/app/groups/${TEST_GROUP.id}/todos`,
    role: "caretaker",
  });

describe("a todo row", () => {
  test("in the context look has no tick and links to its todo", async () => {
    await show("context");
    const row = getByCss(`[data-todo="${ID}"]`);
    expect(row.getByRole("checkbox").all()).toHaveLength(0);
    await expect
      .element(row.getByRole("link", { name: MOVE.title }))
      .toHaveAttribute("href", `/app/groups/${TEST_GROUP.id}/todos/${ID}`);
  });

  test("in the list look has its tick", async () => {
    await show("list");
    const row = getByCss(`[data-todo="${ID}"]`);
    await expect
      .element(row.getByRole("checkbox", { name: `Mark “${MOVE.title}” done` }))
      .toBeInTheDocument();
  });

  const LONG: LocalTodo = {
    ...MOVE,
    title: "Get ready for the move to the new flat across town, with the boxes, the van and the keys",
  };
  const quickAdd = (todo: LocalTodo) => <TodoQuickAdd parent={todo} form="compact" inline className="mt-1" />;
  const opener = (todo: LocalTodo) => `Add subtask to ${todo.title}`;
  const must = <T,>(el: T | null | undefined, what: string): T => {
    if (!el) throw new Error(`No ${what}`);
    return el;
  };

  test("in the easy look puts the add-subtask button at the end of the title's line", async () => {
    await show("easy", quickAdd(LONG), LONG);
    const row = getByCss(`[data-todo="${ID}"]`);
    const button = row.getByRole("button", { name: opener(LONG) });
    await expect.element(button).toBeVisible();
    const line = must(button.element().closest("[data-todo-title-line]"), "title line");
    const title = must(line.querySelector("[data-todo-title]"), "title");
    expect(title.textContent).toBe(LONG.title);
    // The same line as the title, after it.
    expect(title.parentElement).toBe(line);
    expect(title.compareDocumentPosition(button.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Right-aligned, beside the title (which wraps before it), at its first line's height.
    const box = button.element().getBoundingClientRect();
    const text = title.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(text.right);
    expect(Math.round(box.right)).toBe(Math.round(line.getBoundingClientRect().right));
    expect(box.top).toBeLessThan(text.top + 16);
    expect(text.height).toBeGreaterThan(box.height);
    // Opened, its field takes the line below, the row's text width.
    await userEvent.click(button);
    const field = page.getByRole("textbox", { name: "New subtask" });
    await expect.element(field).toHaveFocus();
    const form = must(field.element().closest("form"), "form");
    expect(form.parentElement?.parentElement).toBe(line);
    expect(form.getBoundingClientRect().top).toBeGreaterThanOrEqual(text.bottom);
    expect(Math.round(form.getBoundingClientRect().width)).toBe(
      Math.round(line.getBoundingClientRect().width),
    );
  });
});

describe("my avatar on a row", () => {
  /** The avatar at each commit of the row, its first included. */
  let seen: { text: string | null; width: number; height: number }[];
  beforeEach(() => {
    seen = [];
  });
  const record = () => {
    const avatar = document.querySelector("[data-todo-assignee] > *");
    if (!avatar) throw new Error("the row shows no avatar");
    const { width, height } = avatar.getBoundingClientRect();
    seen.push({ text: avatar.textContent, width, height });
  };
  const row = (
    <Profiler id="row" onRender={record}>
      <ul>
        <TodoRow
          todo={MOVE}
          nameOf={() => "you"}
          now={Date.parse(at)}
          timeZone={TEST_TIME_ZONE}
          onTick={() => undefined}
          busy={false}
        />
      </ul>
    </Profiler>
  );
  const url = `/app/groups/${TEST_GROUP.id}/todos`;
  const NO_ROWS: MemberRow[] = [];

  /** A screen that reads the members already, and shows the row on a press. */
  function Reader() {
    const query = membersQuery(TEST_GROUP.id);
    const members = useLiveQuery<MemberRow>(query.sql, query.params, NO_ROWS);
    const [shown, setShown] = useState(false);
    return (
      <>
        <button type="button" disabled={members.length === 0} onClick={() => setShown(true)}>
          Show
        </button>
        {shown && row}
      </>
    );
  }

  test("has my initials from its first commit when the members are read already", async () => {
    const device = await renderWithDevice({ element: <Reader />, url, role: "caretaker" });
    await userEvent.click(page.getByRole("button", { name: "Show" }));
    await waitUntil(() => seen.length > 0, "the row");
    await device.settle();
    expect(new Set(seen.map(({ text }) => text))).toEqual(new Set(["AM"]));
  });

  test("with no one reading them, is an empty space of its size until they come", async () => {
    await renderWithDevice({ element: row, url, role: "caretaker" });
    await waitUntil(() => seen.at(-1)?.text === "AM", "my initials");
    expect(seen[0]?.text).toBe("");
    expect(seen.map(({ text }) => text)).not.toContain("?");
    expect(seen[0]?.width).toBeGreaterThan(0);
    for (const { width, height } of seen)
      expect({ width, height }).toEqual({ width: seen[0]?.width, height: seen[0]?.height });
  });
});
