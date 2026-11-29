import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";
import type { LocalTodo, TodoRow } from "~/lib/todos/todos.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { assigneeOf, todoState } from "@caretook/data/domain";
import { formatDate } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { todosQuery, toTodos } from "~/lib/todos/todos.sync";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's todo sheet: the group's open todos to tick off by hand, in
// the Todos tab's order (overdue and today first, then by due day, undated
// last), each top-level todo with its open subtasks indented under it; a
// repeating todo is its one open row. Each row: a tick box, the title, when
// it's due, who it's assigned to and a box for initials. Blank rows follow
// for new todos. From the device's copy, live.

/** How many blank rows follow the todos, for writing in new ones. */
export const TODO_WRITE_IN_ROWS = 8;

type TodosRows = { todoRows: TodoRow[]; memberRows: MemberRow[] };

/** One printed todo: its depth in its tree (0 for a top-level one). */
export type TodoSheetRow = { id: string; title: string; due: string; assignee: string; depth: number };

/** The due cell as it reads on paper: "Jun 9, 2027 14:00", "Overdue · Jun 7, 2027", or blank. */
const dueCell = (todo: LocalTodo, now: Date, timeZone: string) => {
  if (!todo.dueOn) return "";
  const day = `${formatDate(todo.dueOn)}${todo.dueTime ? ` ${todo.dueTime}` : ""}`;
  return todoState(todo, now, timeZone) === "overdue" ? `Overdue · ${day}` : day;
};

/**
 * The sheet's rows: open, live todos as trees (`todoTrees`, the lists' one
 * order), flattened with each subtask's depth. `nameOf` names a member
 * assignee; a typed-in name prints as typed, nobody as blank.
 */
export const todoSheet = (
  todos: readonly LocalTodo[],
  now: Date,
  timeZone: string,
  nameOf: (userId: string) => string = () => "",
): TodoSheetRow[] => {
  const open = todos.filter((t) => !t.doneAt && !t.deletedAt);
  const rows: TodoSheetRow[] = [];
  const walk = (node: TodoTreeNode<LocalTodo>, depth: number) => {
    const { todo } = node;
    const who = assigneeOf(todo);
    rows.push({
      id: todo.id,
      title: todo.title,
      due: dueCell(todo, now, timeZone),
      assignee: who.type === "member" ? nameOf(who.userId) : who.type === "name" ? who.name : "",
      depth,
    });
    for (const child of node.children) walk(child, depth + 1);
  };
  for (const tree of todoTrees(open, { now, timeZone })) walk(tree, 0);
  return rows;
};

const TITLE = "Todos";
const MARKS = "Tick the box when it's done and add your initials. Write new todos on the blank lines.";
const BOX = "border-base-content inline-block size-6 border-2 align-middle";
const CELL = "border-base-300 border-b px-2 py-2 align-middle";
const INDENT = ["", "pl-8", "pl-14"];

function TodosSheet({ groupId, initial, now }: BookletSheetProps<TodosRows>) {
  const headingId = useId();
  const group = useGroup();
  const timeZone = group.recipient?.timeZone || "UTC";
  const tq = todosQuery(groupId);
  const todoRows = useLiveQuery<TodoRow>(tq.sql, tq.params, initial.todoRows);
  const mq = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(mq.sql, mq.params, initial.memberRows);
  const rows = useMemo(
    () =>
      todoSheet(toTodos(todoRows), now, timeZone, (userId) => {
        return members.find((m) => m.user_id === userId)?.name ?? "Former member";
      }),
    [todoRows, members, now, timeZone],
  );

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-todos=""
    >
      <BookletPageHeader title={TITLE} headingId={headingId} now={now} />
      <p className="text-sm" data-booklet-marks="">
        {MARKS}
      </p>
      <table className="w-full border-collapse text-left">
        <thead className="text-base-content/70 text-sm">
          <tr>
            <th className={`${CELL} w-10`}>
              <span className="sr-only">Done</span>
            </th>
            <th className={CELL}>Todo</th>
            <th className={CELL}>Due</th>
            <th className={CELL}>Who</th>
            <th className={`${CELL} w-20`}>Initials</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-booklet-todo={row.id} data-todo-depth={row.depth}>
              <td className={CELL}>
                <span className={BOX} data-todo-box="" aria-hidden="true" />
              </td>
              <td className={`${CELL} ${INDENT[row.depth] ?? INDENT.at(-1)}`} data-todo-field="title">
                {row.title}
              </td>
              <td className={`${CELL} text-sm`} data-todo-field="due">
                {row.due}
              </td>
              <td className={`${CELL} text-sm`} data-todo-field="assignee">
                {row.assignee}
              </td>
              <td className={CELL}>
                <span
                  className="border-base-content inline-block h-7 w-16 border-2 align-middle"
                  data-todo-initials=""
                  aria-hidden="true"
                />
              </td>
            </tr>
          ))}
          {Array.from({ length: TODO_WRITE_IN_ROWS }, (_, n) => (
            <tr key={`write-in-${n}`} className="h-12" data-booklet-write-in="">
              <td className={CELL}>
                <span className={BOX} data-todo-box="" aria-hidden="true" />
              </td>
              <td className={CELL} />
              <td className={CELL} />
              <td className={CELL} />
              <td className={CELL} />
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

export const page: BookletPage<TodosRows> = {
  id: "todos",
  order: 70,
  title: TITLE,
  purpose: "The open todos to tick off by hand, with blank lines for new ones.",
  marks: MARKS,
  orientation: "portrait",
  visible: () => true,
  load: async (db, groupId) => {
    const [todoRows, memberRows] = await Promise.all([
      readRows<TodoRow>(db, todosQuery(groupId)),
      readRows<MemberRow>(db, membersQuery(groupId)),
    ]);
    return { todoRows, memberRows };
  },
  Sheet: TodosSheet,
};
