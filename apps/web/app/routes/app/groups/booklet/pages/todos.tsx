import type { Words } from "@caretook/data/i18n";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";
import type { LocalTodo, TodoRow } from "~/lib/todos/todos.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { describedPage } from "~/lib/booklet/booklet";
import { assigneeLabel, clockText, todoState } from "@caretook/data/domain";
import { formatDate } from "@caretook/data/schema";
import { booklet, bookletLogs } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { todosQuery, toTodos } from "~/lib/todos/todos.sync";
import { BookletPageHeader } from "../BookletPageHeader";
import { MarksLine, SheetTable, TickBox } from "../WriteIn";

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
const dueCell = (todo: LocalTodo, now: Date, timeZone: string, words: Words) => {
  if (!todo.dueOn) return "";
  const t = words.of(bookletLogs);
  const day = formatDate(todo.dueOn, words.locale);
  // The due time is stored "HH:MM"; it reads by the person's clock.
  const when = todo.dueTime ? t("todos.dueAt", { day, time: clockText(todo.dueTime, words) }) : day;
  return todoState(todo, now, timeZone) === "overdue" ? t("todos.overdue", { when }) : when;
};

/**
 * The sheet's rows: open, live todos as trees (`todoTrees`, the lists' one
 * order), flattened with each subtask's depth. `nameOf` names a member
 * assignee; a saved person and a typed-in name print by name, nobody as blank.
 */
export const todoSheet = (
  todos: readonly LocalTodo[],
  now: Date,
  timeZone: string,
  nameOf: (userId: string) => string = () => "",
  words: Words = activeWords(),
): TodoSheetRow[] => {
  const open = todos.filter((t) => !t.doneAt && !t.deletedAt);
  const rows: TodoSheetRow[] = [];
  const walk = (node: TodoTreeNode<LocalTodo>, depth: number) => {
    const { todo } = node;
    const who = assigneeLabel(todo, nameOf, words);
    rows.push({
      id: todo.id,
      title: todo.title,
      due: dueCell(todo, now, timeZone, words),
      assignee: who.type === "none" ? "" : who.label,
      depth,
    });
    for (const child of node.children) walk(child, depth + 1);
  };
  for (const tree of todoTrees(open, { now, timeZone })) walk(tree, 0);
  return rows;
};

const CELL = "border-base-300 border-b px-2 py-2 align-middle";

/** A row's left padding in rem, at any depth: the cell's own, then a step a level, so a box sits under its parent's text. */
const CELL_PAD = 0.5;
const STEP = 2.5; // the size-6 box and gap-4, as the box column's w-10 in the head
const indent = (depth: number) => ({ paddingLeft: `${CELL_PAD + depth * STEP}rem` });

/** The box a row is signed off in, on a printed todo and a handwritten one alike. */
const InitialsBox = () => (
  <span
    className="border-base-content inline-block h-7 w-16 border-2 align-middle"
    data-todo-initials=""
    aria-hidden="true"
  />
);

function TodosSheet({ groupId, initial, now }: BookletSheetProps<TodosRows>) {
  const headingId = useId();
  const group = useGroup();
  const t = useText(bookletLogs);
  const shared = useText(booklet);
  const words = useWords();
  const timeZone = group.recipient?.timeZone || "UTC";
  const tq = todosQuery(groupId);
  const todoRows = useLiveQuery<TodoRow>(tq.sql, tq.params, initial.todoRows);
  const mq = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(mq.sql, mq.params, initial.memberRows);
  const rows = useMemo(
    () =>
      todoSheet(
        toTodos(todoRows),
        now,
        timeZone,
        (userId) => members.find((m) => m.user_id === userId)?.name ?? t("todos.formerMember"),
        words,
      ),
    [todoRows, members, now, timeZone, t, words],
  );

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-todos=""
    >
      <BookletPageHeader title={t("todos.title")} headingId={headingId} now={now} />
      <MarksLine marks={t("todos.marks")} />
      <SheetTable>
        <table className="w-full border-collapse text-left">
          <thead className="text-base-content/70 text-sm">
            <tr>
              <th className={`${CELL} w-10`}>
                <span className="sr-only">{shared("writeIn.done")}</span>
              </th>
              <th className={CELL}>{t("todos.columns.todo")}</th>
              <th className={CELL}>{t("todos.columns.due")}</th>
              <th className={CELL}>{t("todos.columns.who")}</th>
              <th className={`${CELL} w-20`}>{shared("writeIn.initials")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} data-booklet-todo={row.id} data-todo-depth={row.depth}>
                {/* Across the Done and Todo columns, so the box moves in with the title. */}
                <td className={CELL} style={indent(row.depth)} colSpan={2} data-todo-field="title">
                  <div className="flex items-center gap-4">
                    <TickBox data-todo-box="" />
                    <span className="min-w-0">{row.title}</span>
                  </div>
                </td>
                <td className={`${CELL} text-sm`} data-todo-field="due">
                  {row.due}
                </td>
                <td className={`${CELL} text-sm`} data-todo-field="assignee">
                  {row.assignee}
                </td>
                <td className={CELL}>
                  <InitialsBox />
                </td>
              </tr>
            ))}
          </tbody>
          {/* Together on one sheet: one that runs over takes them all, never a sheet for one empty row. */}
          <tbody className="print:break-inside-avoid">
            {Array.from({ length: TODO_WRITE_IN_ROWS }, (_, n) => (
              <tr key={`write-in-${n}`} className="h-12" data-booklet-write-in="">
                <td className={CELL}>
                  <TickBox data-todo-box="" />
                </td>
                <td className={CELL} />
                <td className={CELL} />
                <td className={CELL} />
                <td className={CELL}>
                  <InitialsBox />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SheetTable>
    </article>
  );
}

export const page: BookletPage<TodosRows> = {
  id: "todos",
  order: 70,
  ...describedPage((words) => {
    const t = words.of(bookletLogs);
    return {
      title: t("todos.title"),
      purpose: t("todos.purpose"),
      marks: t("todos.marks"),
    };
  }),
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
