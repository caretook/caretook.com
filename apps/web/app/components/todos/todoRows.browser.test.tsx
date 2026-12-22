import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { heldLook } from "@caretook/ui/test";
import { renderWithDevice, renderInRouter } from "../../../test/device";
import { shortHold } from "../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { TEST_GROUP, todo, TEST_RECIPIENT, TEST_TIME_ZONE, TEST_USER } from "../../../test/fixtures";
import type { GroupRole } from "../../../test/fixtures";
import { getSync, useLiveQuery } from "~/lib/sync";
import { clearTodoUndo } from "~/lib/todos/todoUndo";
import * as todosRoute from "../../routes/app/groups/todos/route";
import type { LocalTodo } from "~/lib/todos/todos.sync";
import { getByCss } from "../../../test/locators";
import { TodoTree } from "./TodoTree";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { useState, Profiler } from "react";
import { TickBox } from "./TickBox";
import { TodoRow } from "./TodoRow";
import type { TodoRowLook } from "./TodoRow";
import { membersQuery } from "~/lib/timeline/timeline.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import { found, waitUntil } from "../../../test/found";

describe("todo tick failure", () => {
  // A tick or Undo whose local write throws (B-527): the person is told, no
  // rejection goes unhandled, and the todo stays as it really is.

  const TITLE = "Call the pharmacy";
  const ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fb001";
  const FAILED = "Couldn't save that. Try again.";

  const open = () =>
    renderWithDevice({
      route: { path: "/app/groups/:groupId/todos", module: todosRoute },
      url: `/app/groups/${TEST_GROUP.id}/todos`,
      fixtures: [todo({ id: ID, title: TITLE })],
    });

  const doneAt = async (device: Awaited<ReturnType<typeof open>>) =>
    (await device.query<{ done_at: string | null }>("SELECT done_at FROM todo WHERE id = ?", [ID]))[0]
      ?.done_at;

  const failNextWrite = () =>
    vi.spyOn(getSync().drizzle, "transaction").mockRejectedValueOnce(new Error("disk I/O error"));

  const unhandled: unknown[] = [];
  const onUnhandled = (event: PromiseRejectionEvent) => {
    unhandled.push(event.reason);
    event.preventDefault();
  };

  beforeEach(() => {
    unhandled.length = 0;
    window.addEventListener("unhandledrejection", onUnhandled);
    // The hook logs what it caught; keep the expected error out of the output.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    window.removeEventListener("unhandledrejection", onUnhandled);
    vi.restoreAllMocks();
    clearTodoUndo();
  });

  describe("a todo write that throws", () => {
    test("a failed Done says so, offers no Undo and leaves the todo open; a failed Undo says so in a toast that offers Undo again, and leaves the todo done", async () => {
      shortHold(TICK_HOLD_MS, LEAVE_MS);
      const device = await open();
      failNextWrite();

      await userEvent.click(page.getByRole("checkbox", { name: `Mark “${TITLE}” done` }));

      await expect.element(page.getByRole("alert")).toBeVisible();
      await device.settle();
      expect(await doneAt(device)).toBeNull();
      await expect.element(page.getByRole("checkbox", { name: `Mark “${TITLE}” done` })).not.toBeChecked();
      await expect.element(page.getByRole("alertdialog", { name: `Done: ${TITLE}` })).not.toBeInTheDocument();
      expect(unhandled).toEqual([]);

      // A failed Undo says so in a toast that offers Undo again, and leaves the todo done.
      await userEvent.click(page.getByRole("checkbox", { name: `Mark “${TITLE}” done` }));
      const undo = page
        .getByRole("alertdialog", { name: `Done: ${TITLE}` })
        .getByRole("button", { name: "Undo" });
      await expect.element(undo).toBeInTheDocument();
      await device.settle();
      failNextWrite();

      await userEvent.click(undo);

      const again = page.getByRole("alertdialog", { name: FAILED });
      await expect.element(again).toBeInTheDocument();
      await device.settle();
      expect(await doneAt(device)).not.toBeNull();
      expect(unhandled).toEqual([]);

      // Its Undo tries again, and this time it reopens.
      await userEvent.click(again.getByRole("button", { name: "Undo" }));
      await expect.poll(() => doneAt(device)).toBeNull();
    });
  });
});

describe("todo tree", () => {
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
  };
  const show = ({ adding = false, role = "caretaker", matches }: Options = {}) =>
    renderWithDevice({
      element: (
        <TodoTree
          trees={todoTrees(TODOS, { now: Date.now(), timeZone: TEST_TIME_ZONE, matches })}
          adding={adding}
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

  describe("steps that swap places", () => {
    test("slide from where they were, whatever their heights; the first render slides nothing", async () => {
      const NOW = Date.parse(at);
      const LONG = todo(MOVERS, "Book the movers, and ask each for a price ".repeat(4), { parentId: MOVE });
      const [root] = todoTrees([TODOS[0]!, TODOS[1]!, TODOS[2]!, LONG], {
        now: NOW,
        timeZone: TEST_TIME_ZONE,
      });
      function Swapping() {
        const [swapped, setSwapped] = useState(false);
        const children = swapped ? [...root!.children].reverse() : root!.children;
        return (
          <>
            <button type="button" onClick={() => setSwapped(true)}>
              Swap
            </button>
            <TodoTree
              trees={[{ ...root!, children }]}
              nameOf={() => "Sam Okafor"}
              now={NOW}
              timeZone={TEST_TIME_ZONE}
              onTick={() => undefined}
              busy={false}
            />
          </>
        );
      }
      await renderWithDevice({ element: <Swapping />, url: `/app/groups/${TEST_GROUP.id}/todos` });
      const steps = [
        await found(() => rowOf(PACK).element()),
        await found(() => rowOf(MOVERS).element()),
      ].map((row) => row.closest("li")!);
      expect(steps.flatMap((li) => li.getAnimations())).toEqual([]);
      const before = steps.map((li) => li.getBoundingClientRect().top);
      // Not `userEvent`: the slide is short, and could be over before it answers.
      (page.getByRole("button", { name: "Swap" }).element() as HTMLButtonElement).click();
      await Promise.resolve();
      const slides = steps.map((li) => li.getAnimations().find((a) => !(a instanceof CSSTransition)));
      for (const slide of slides) {
        slide?.pause();
        if (slide) slide.currentTime = 0;
      }
      for (const [i, li] of steps.entries()) {
        const from = li.getBoundingClientRect().top;
        slides[i]?.finish();
        const to = li.getBoundingClientRect().top;
        expect({
          i,
          fromOldPlace: Math.abs(from - (before[i] ?? 0)) < 2,
          moved: Math.abs(to - from) > 20,
        }).toEqual({
          i,
          fromOldPlace: true,
          moved: true,
        });
      }
    });
  });

  describe("the todo tree", () => {
    test("lists a context ancestor with the match under it, and nothing else; adds nothing without adding", async () => {
      await show({ matches: (t) => t.id === TAPE });
      for (const shown of [MOVE, PACK, TAPE]) await expect.element(rowOf(shown)).toBeInTheDocument();
      expect(document.querySelector(`[data-todo="${MOVERS}"]`)).toBeNull();
      expect(document.querySelector(`[data-todo="${LABELS}"]`)).toBeNull();
      expect(addButtons()).toHaveLength(0);
    });

    test("with adding, a writer's list rows offer Add subtask in the ⋯ where one may go, and no inline button", async () => {
      await show({ adding: true });
      await expect.element(rowOf(MOVE)).toBeVisible();
      expect(addButtons()).toHaveLength(0);
      expect(await menuItems("Pack the kitchen")).toContain("Add step");
      // The third level is the deepest: no subtask goes under it.
      expect(await menuItems("Buy packing tape")).not.toContain("Add step");
    });

    test("with adding, a context row gets no ⋯", async () => {
      await show({ adding: true, matches: (t) => t.id === PACK });
      await expect.element(rowOf(PACK)).toBeVisible();
      expect(rowOf(MOVE).element().querySelector("[data-todo-menu]")).toBeNull();
      expect(await menuItems("Pack the kitchen")).toContain("Add step");
    });

    test("with adding, a viewer gets no quick add and no ⋯", async () => {
      await show({ adding: true, role: "viewer" });
      await expect.element(rowOf(MOVE)).toBeInTheDocument();
      expect(addButtons()).toHaveLength(0);
      expect(document.querySelector("[data-todo-menu]")).toBeNull();
    });
  });
});

describe("todo undo close", () => {
  // The tick's Undo toast closed with its x ends its offer: the next tick
  // starts a fresh "Done: <title>" whose Undo reopens only that todo. A tick
  // while the toast is still up joins it, as before.

  const FIRST = { id: "3b8f2c10-6a4d-4e7b-9c21-5d0e8f1a7001", title: "Water the ferns" };
  const SECOND = { id: "3b8f2c10-6a4d-4e7b-9c21-5d0e8f1a7002", title: "Fold the laundry" };

  const open = () =>
    renderWithDevice({
      route: { path: "/app/groups/:groupId/todos", module: todosRoute },
      url: `/app/groups/${TEST_GROUP.id}/todos`,
      fixtures: [todo(FIRST), todo(SECOND)],
    });

  const tick = (title: string) =>
    userEvent.click(page.getByRole("checkbox", { name: `Mark “${title}” done` }));
  /**
   * A ticked todo's row has moved to Done. The toast comes with the write, before the lists' own queries
   * move the rows: a click on another row before that can land on the one that took its place.
   */
  const movedToDone = async (title: string) => {
    await expect
      .element(page.getByRole("checkbox", { name: `Mark “${title}” done` }))
      .not.toBeInTheDocument();
    await expect.element(page.getByRole("checkbox", { name: `Reopen “${title}”` })).toBeInTheDocument();
  };
  const undoToast = (message: string) => page.getByRole("alertdialog", { name: message });
  const TOAST = () => document.querySelector("[data-todo-undo-toast]");

  const done = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
    (await device.query<{ done_at: string | null }>("SELECT done_at FROM todo WHERE id = ?", [id]))[0]
      ?.done_at != null;

  afterEach(() => clearTodoUndo());

  describe("closing a todo's Undo toast", () => {
    test("a tick before the toast is closed joins it; closed with its x, the next tick starts a fresh offer whose Undo reopens only that todo", async () => {
      const device = await open();
      await expect
        .element(page.getByRole("checkbox", { name: `Mark “${FIRST.title}” done` }))
        .toBeInTheDocument();

      await tick(FIRST.title);
      await expect.element(undoToast(`Done: ${FIRST.title}`)).toBeInTheDocument();
      await movedToDone(FIRST.title);
      await tick(SECOND.title);
      const both = undoToast("Done: 2 to-dos");
      await expect.element(both).toBeInTheDocument();
      await expect.poll(() => document.querySelectorAll("[data-todo-undo-toast]").length).toBe(1);
      await userEvent.click(both.getByRole("button", { name: "Undo" }));
      await expect.poll(() => done(device, FIRST.id)).toBe(false);
      await expect.poll(() => done(device, SECOND.id)).toBe(false);

      await tick(FIRST.title);
      const first = undoToast(`Done: ${FIRST.title}`);
      await expect.element(first).toBeInTheDocument();
      await movedToDone(FIRST.title);
      await userEvent.click(first.getByRole("button", { name: "Dismiss" }));
      await expect.poll(TOAST).toBeNull();

      await tick(SECOND.title);
      const second = undoToast(`Done: ${SECOND.title}`);
      await expect.element(second).toBeInTheDocument();
      await expect.element(undoToast("Done: 2 to-dos")).not.toBeInTheDocument();
      await expect.poll(() => done(device, SECOND.id)).toBe(true);

      await userEvent.click(second.getByRole("button", { name: "Undo" }));
      await expect.poll(() => done(device, SECOND.id)).toBe(false);
      await device.settle();
      expect(await done(device, FIRST.id)).toBe(true);
    });
  });
});

describe("Tick box", () => {
  describe("TickBox", () => {
    test("the logo's mark shows once ticked and draws in only on a tick, never on mount", async () => {
      function Example() {
        const [done, setDone] = useState(false);
        return (
          <>
            <TickBox aria-label="Open" checked={done} onChange={(e) => setDone(e.currentTarget.checked)} />
            <TickBox aria-label="Already done" checked readOnly />
          </>
        );
      }
      const { screen } = await renderInRouter(<Example />);
      const boxes = [...document.querySelectorAll<HTMLElement>("[data-tick-box]")];
      const [open, already] = boxes;

      // Done on mount: the mark, still.
      expect(already?.querySelector("[data-tick-mark]")).not.toBeNull();
      expect(already?.hasAttribute("data-drawing")).toBe(false);

      // Open: no mark; ticked, it draws in; reopened, it's gone.
      expect(open?.querySelector("[data-tick-mark]")).toBeNull();
      const tick = screen.getByRole("checkbox", { name: "Open" });
      await userEvent.click(tick);
      await expect.element(tick).toBeChecked();
      expect(open?.querySelector("[data-tick-mark]")).not.toBeNull();
      expect(open?.hasAttribute("data-drawing")).toBe(true);
      await userEvent.click(tick);
      await expect.element(tick).not.toBeChecked();
      expect(open?.querySelector("[data-tick-mark]")).toBeNull();
      expect(open?.hasAttribute("data-drawing")).toBe(false);
    });
  });
});

describe("a tick box held down", () => {
  test("fills, by itself or by its label, ticked or not; a disabled one doesn't", async () => {
    await renderInRouter(
      <>
        {[false, true].map((checked) => (
          <label key={String(checked)}>
            <TickBox checked={checked} onChange={() => undefined} /> {checked ? "Ticked" : "Open"} dose
          </label>
        ))}
        <TickBox aria-label="Not mine" checked={false} disabled readOnly />
      </>,
    );
    const fills = async (el: Element, box: Element = el) => {
      const { rest, held } = await heldLook(el, box);
      return rest.backgroundColor !== held.backgroundColor;
    };
    for (const name of ["Open dose", "Ticked dose"]) {
      const box = page.getByRole("checkbox", { name }).element();
      const label = await found(() => box.closest("label"));
      expect(await fills(box), name).toBe(true);
      expect(await fills(label, box), `${name}, by its label`).toBe(true);
    }
    expect(await fills(page.getByRole("checkbox", { name: "Not mine" }).element())).toBe(false);
  });
});

describe("todo row", () => {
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

  const show = (look: TodoRowLook) =>
    renderWithDevice({
      element: (
        <ul>
          <TodoRow
            todo={MOVE}
            look={look}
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
});
