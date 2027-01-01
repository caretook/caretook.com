import type { Words } from "@caretook/data/i18n";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";
import type { LocalTodo, TodoRow } from "~/lib/todos/todos.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { describedPage } from "~/lib/booklet/booklet";
import { assigneeLabel, clockText, todoState } from "@caretook/data/domain";
import { formatDate } from "@caretook/data/schema";
import { bookletLogs, medicationPrint } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { ContinuedLine } from "~/components/print/ContinuedLine";
import { sheetType } from "~/components/print/sheetType";
import { useGroup } from "~/lib/app-shell/group";
import { sheetPeople } from "~/lib/booklet/sheetPeople";
import { againHeight, rowSheets } from "~/lib/booklet/sheetFlow";
import { SHEET_MM, wrappedLines } from "~/lib/booklet/typeStep";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { todosQuery, toTodos } from "~/lib/todos/todos.sync";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader, useSheetOwner } from "../BookletPageHeader";
import {
  FillSquare,
  inUnits,
  NewTodoBoxes,
  PeopleLegend,
  SHEET_UNIT,
  SheetTable,
  typeInUnits,
} from "../WriteIn";

// The booklet's to-do list: the group's open todos to do away from the phone, in the Todos tab's order (overdue and
// today first, then by due day, undated last), each top-level todo with its open subtasks indented under it; a
// repeating todo is its one open row. Each row: the title with who it's for under it, when it's due, a square for
// done and one under the initials of whoever did it. Boxes for new todos follow. From the device's copy, live.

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

const CELL = "border-base-content/25 border px-2 align-middle";

/** A row's left padding in rem, at any depth: the cell's own, then a step a level. */
const indent = (depth: number) => ({ paddingLeft: `${0.5 + depth * 1.5}rem` });

/** A square's side, and a row's least height: room for the initials over it. */
const SIDE = { width: inUnits(37.8), height: inUnits(37.8) };
const ROW = { height: inUnits(75.6) };
/** In millimeters on paper: the title, whose it is and the two lines under them; the column headings; a row. */
const TOP_MM = 24;
const HEAD_MM = 7.6;
const ROW_MM = 10.1;
/** The heading, the three boxes for new to-dos and who did it, which stay together. */
const NEW_MM = 57;

/** How high a row stands on paper. */
const rowHeight = (row: TodoSheetRow) => {
  const line = (points: number, leading: number) => (points * leading * 25.4) / 72;
  const title = wrappedLines(row.title, SHEET_MM.width * 0.67 - 4.3 - row.depth * 6.4, 9.5) * line(9.5, 1.32);
  const due = wrappedLines(row.due, SHEET_MM.width * 0.12 - 4.3, 9) * line(9, 1.3);
  return Math.max(ROW_MM, title + (row.assignee ? line(8.5, 1.32) : 0) + 2, due);
};

function TodosSheet({ groupId, initial, now }: BookletSheetProps<TodosRows>) {
  const headingId = useId();
  const { name: whose } = useSheetOwner(now);
  const group = useGroup();
  const t = useText(bookletLogs);
  const print = useText(medicationPrint);
  const words = useWords();
  const timeZone = group.recipient?.timeZone || "UTC";
  const tq = todosQuery(groupId);
  const todoRows = useLiveQuery<TodoRow>(tq.sql, tq.params, initial.todoRows);
  const mq = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(mq.sql, mq.params, initial.memberRows);
  const people = useMemo(() => sheetPeople(members, words.locale), [members, words.locale]);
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

  const { sheets, footApart } = rowSheets(rows.map(rowHeight), {
    top: TOP_MM,
    head: HEAD_MM,
    foot: NEW_MM,
    again: againHeight(`${print("list.continued", { title: t("todos.title") })} · ${whose}`, 1),
  });
  const goesOn = <ContinuedLine title={t("todos.title")}>{whose}</ContinuedLine>;

  return (
    <BookletArticle
      headingId={headingId}
      className="space-y-3 print:space-y-0"
      style={SHEET_UNIT}
      data-booklet-todos=""
    >
      <BookletPageHeader title={t("todos.title")} headingId={headingId} now={now} />
      <div className={`text-sm print:mt-[1.2mm] ${sheetType.small}`} data-booklet-marks="">
        <p>
          <RichText of={bookletLogs} k="todos.guide.done" parts={{ strong: <strong /> }} />
        </p>
        <p>{t("todos.guide.new")}</p>
      </div>
      {rows.length ? (
        <SheetTable>
          {/* A table a sheet, its headings on each: Safari repeats none, and cuts a row at a sheet's end. */}
          {sheets.map(({ from, to }, n) => (
            <div key={n} className={n ? "-mt-px print:mt-0 print:break-before-page" : "print:mt-[4mm]"}>
              {n > 0 && goesOn}
              <table
                className={`w-full min-w-xl border-collapse text-left ${sheets.length > 1 ? "table-fixed" : ""} print:min-w-0 print:table-fixed ${sheetType.table}`}
              >
                <thead
                  className={`${n ? "hidden print:table-header-group" : ""} text-base-content/70 text-sm ${sheetType.tableHead}`}
                >
                  <tr style={{ height: inUnits(56.7) }}>
                    <th className={CELL}>{t("todos.columns.todo")}</th>
                    <th className={`${CELL} w-[12%]`}>{t("todos.columns.due")}</th>
                    <th className={`${CELL} w-[7%] text-center`}>{t("todos.columns.done")}</th>
                    <th className={`${CELL} w-[14%] text-center`}>{t("todos.columns.doneBy")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(from, to).map((row) => (
                    <tr key={row.id} style={ROW} data-booklet-todo={row.id} data-todo-depth={row.depth}>
                      <td className={`${CELL} py-1`} style={indent(row.depth)}>
                        <span className="block" data-todo-field="title">
                          {row.title}
                        </span>
                        {row.assignee ? (
                          <span
                            className={`text-base-content/70 block text-sm ${sheetType.tableHead}`}
                            data-todo-field="assignee"
                          >
                            {row.assignee}
                          </span>
                        ) : null}
                      </td>
                      <td className={`${CELL} text-sm ${sheetType.small}`} data-todo-field="due">
                        {row.due}
                      </td>
                      <td className={`${CELL} text-center`}>
                        <FillSquare style={SIDE} data-todo-done="" />
                      </td>
                      <td className={CELL}>
                        <div className="flex justify-center" style={{ gap: inUnits(22.7) }}>
                          {people.map((person) => (
                            <span key={person.id} className="text-base-content/75 flex flex-col items-center">
                              <span style={{ fontSize: typeInUnits(6), lineHeight: 1.15 }}>
                                {person.initials}
                              </span>
                              <FillSquare style={SIDE} data-todo-done-by={person.id} />
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </SheetTable>
      ) : null}
      {/* Together on one sheet: one that runs over takes them all, never a sheet for one empty box. */}
      <section
        className={`space-y-1 print:pt-[2mm] ${footApart ? "print:break-before-page" : ""}`}
        aria-labelledby={`${headingId}-new`}
        data-todo-new=""
      >
        {footApart && goesOn}
        <h3
          id={`${headingId}-new`}
          className="font-semibold print:mb-[0.5mm]"
          style={{ fontSize: typeInUnits(9), lineHeight: 1.15 }}
        >
          {t("newTodos.title")}
          <span className="text-base-content/75 font-normal"> · {t("newTodos.hint")}</span>
        </h3>
        <NewTodoBoxes />
        <div className="pt-4 print:pt-[6mm]">
          <PeopleLegend label={t("todos.doneByLegend")} people={people} />
        </div>
      </section>
    </BookletArticle>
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
