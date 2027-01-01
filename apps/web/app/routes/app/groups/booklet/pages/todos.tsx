import type { Words } from "@caretook/data/i18n";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { SheetPerson } from "~/lib/booklet/sheetPeople";
import type { TodoPlace } from "~/lib/booklet/todoSheets";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";
import type { LocalTodo, TodoRow } from "~/lib/todos/todos.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { describedPage } from "~/lib/booklet/booklet";
import { assigneeLabel, clockText, todoState } from "@caretook/data/domain";
import { formatDate } from "@caretook/data/schema";
import { bookletLogs } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { PaperText } from "~/components/print/PaperText";
import { useGroup } from "~/lib/app-shell/group";
import { sheetPeople } from "~/lib/booklet/sheetPeople";
import { todosShown } from "~/lib/booklet/sheetShown";
import {
  BEFORE_ASSIGNEE,
  TODO_COLUMNS,
  TODO_HEAD,
  TODO_PAD,
  TODO_ROW,
  TODO_TOP,
  TODO_TYPE,
  todoSheets,
} from "~/lib/booklet/todoSheets";
import { RichText } from "~/lib/i18n/RichText";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { todoTrees } from "~/lib/todos/todoTreeView";
import { todosQuery, toTodos } from "~/lib/todos/todos.sync";
import { BookletArticle } from "../BookletArticle";
import { SheetFoot, SheetFrame, SheetHead } from "../SheetFrame";
import { useSheetCode } from "../useSheetCodes";
import {
  FillSquare,
  inUnits,
  NewTodoBoxes,
  place,
  SHEET_MARGIN,
  SHEET_WIDTH,
  SheetLabel,
  SheetTable,
  typeInUnits,
  typeUnits,
} from "../WriteIn";

// The booklet's to-do list: the group's open todos to do away from the phone, in the Todos tab's order (overdue and
// today first, then by due day, undated last), each top-level todo with its open subtasks indented under it; a
// repeating todo is its one open row. Each row: the title and who it's for, when it's due, a square for done and one
// under the initials of whoever did it. Boxes for new todos follow. In whole sheets (`lib/booklet/todoSheets.ts`),
// each alike, since one may be photographed alone. From the device's copy, live.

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

const LINE = "border-base-content/25";
/** A square's side on this sheet. */
const SIDE = 37.8;
/** The squares' top in a row of the least height; in a taller one they stand as far from its middle. */
const SQUARES_TOP = 28;
/** Between two people's squares. */
const SIDE_GAP = 22.7;

const COLUMNS = ["todo", "due", "done", "doneBy"] as const;
const WIDTHS = [TODO_COLUMNS.title, TODO_COLUMNS.due, TODO_COLUMNS.done, TODO_COLUMNS.doneBy];
const GRID = { gridTemplateColumns: WIDTHS.map(inUnits).join(" ") };
/** Each column's lines: a table's, drawn by its cells so that no border moves a row. */
const CELL = `${LINE} border-r border-b first:border-l`;

/** One row at its place: its title, and who it's for; when it's due; the squares for done and for who did it. */
function TodoLine({ row, at, people }: { row: TodoSheetRow; at: TodoPlace; people: readonly SheetPerson[] }) {
  const squares = { paddingTop: inUnits((at.height - TODO_ROW) / 2 + SQUARES_TOP) };
  const assignee = row.assignee ? (
    <span
      className={`text-base-content/75 ${at.below ? "block" : ""}`}
      style={{ fontSize: typeInUnits(TODO_TYPE.assignee) }}
    >
      {at.below ? "" : BEFORE_ASSIGNEE}
      <span data-todo-field="assignee">{row.assignee}</span>
    </span>
  ) : null;
  return (
    <div
      role="row"
      className="absolute grid"
      style={{
        ...place({ x: 0, y: at.top - SHEET_MARGIN, width: SHEET_WIDTH, height: at.height }),
        ...GRID,
        lineHeight: TODO_TYPE.leading,
      }}
      data-booklet-todo={row.id}
      data-todo-depth={row.depth}
    >
      <div
        role="cell"
        className={`${CELL} flex flex-col ${at.long ? "justify-start" : "justify-center"}`}
        style={{
          fontSize: typeInUnits(TODO_TYPE.title),
          paddingLeft: inUnits(TODO_PAD + at.indent),
          paddingRight: inUnits(TODO_PAD),
          paddingTop: at.long ? inUnits(6) : 0,
        }}
      >
        <span className="block">
          <span data-todo-field="title">{row.title}</span>
          {assignee}
        </span>
      </div>
      <div
        role="cell"
        className={`${CELL} flex flex-col justify-center`}
        style={{ fontSize: typeInUnits(TODO_TYPE.due), paddingInline: inUnits(TODO_PAD) }}
        data-todo-field="due"
      >
        <span className="block">
          <PaperText>{row.due}</PaperText>
        </span>
      </div>
      <div role="cell" className={`${CELL} flex items-start justify-center`} style={squares}>
        <FillSquare style={{ width: inUnits(SIDE), height: inUnits(SIDE) }} data-todo-done="" />
      </div>
      <div
        role="cell"
        className={`${CELL} flex items-start justify-center`}
        style={{ ...squares, columnGap: inUnits(SIDE_GAP) }}
      >
        {people.map((person) => (
          <span key={person.id} className="relative" style={{ width: inUnits(SIDE) }}>
            <SheetLabel x={-10} y={-19.35} width={SIDE + 20} size={6} bold={false} align="text-center">
              {person.initials}
            </SheetLabel>
            <FillSquare
              style={{ display: "block", width: inUnits(SIDE), height: inUnits(SIDE) }}
              data-todo-done-by={person.id}
            />
          </span>
        ))}
      </div>
    </div>
  );
}

function TodosSheet({ groupId, initial, now }: BookletSheetProps<TodosRows>) {
  const headingId = useId();
  const group = useGroup();
  const t = useText(bookletLogs);
  const words = useWords();
  const timeZone = group.recipient?.timeZone || "UTC";
  const tq = todosQuery(groupId);
  const todoRows = useLiveQuery<TodoRow>(tq.sql, tq.params, initial.todoRows);
  const mq = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(mq.sql, mq.params, initial.memberRows);
  const { locale } = useFormat();
  const people = useMemo(() => sheetPeople(members, locale), [members, locale]);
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

  const byId = new Map(rows.map((row) => [row.id, row]));
  const sheets = useMemo(() => todoSheets(rows, typeUnits), [rows]);
  const shown = useMemo(() => todosShown({ locale, people, sheets }), [locale, people, sheets]);
  const code = useSheetCode(shown);

  return (
    <BookletArticle headingId={headingId} data-booklet-todos="">
      <SheetTable>
        {sheets.map(({ rows: placed, newTodosTop }, n) => (
          <div key={n} className={n ? "mt-8 print:mt-0 print:break-before-page" : ""}>
            <SheetFrame
              suffix={n ? `-${n + 1}` : ""}
              words={sheets.length > 1 ? t("sheet.of", { n: n + 1, count: sheets.length }) : t("sheet.only")}
              code={code}
            >
              <SheetHead
                title={t("todos.title")}
                headingId={n ? undefined : headingId}
                guide={[
                  <RichText
                    key="done"
                    of={bookletLogs}
                    k="todos.guide.done"
                    parts={{ strong: <strong /> }}
                  />,
                  t(newTodosTop === null ? "todos.guide.newLater" : "todos.guide.new"),
                ]}
                now={now}
              />
              {placed.length ? (
                <div role="table" aria-label={t("todos.title")}>
                  <div
                    role="row"
                    className={`text-base-content/75 ${LINE} absolute grid border-t font-semibold`}
                    style={{
                      ...place({ x: 0, y: TODO_TOP - SHEET_MARGIN, width: SHEET_WIDTH, height: TODO_HEAD }),
                      ...GRID,
                      fontSize: typeInUnits(7.5),
                      lineHeight: 1.15,
                    }}
                    data-todo-heads=""
                  >
                    {COLUMNS.map((column, i) => (
                      <div
                        key={column}
                        role="columnheader"
                        className={`${CELL} flex items-center ${i > 1 ? "justify-center" : ""}`}
                        style={{ paddingInline: inUnits(TODO_PAD) }}
                      >
                        {t(`todos.columns.${column}`)}
                      </div>
                    ))}
                  </div>
                  {placed.map((at) => (
                    <TodoLine key={at.id} row={byId.get(at.id)!} at={at} people={people} />
                  ))}
                </div>
              ) : null}
              {newTodosTop === null ? null : (
                <section
                  className="absolute"
                  style={{
                    ...place({ x: 0, y: newTodosTop - SHEET_MARGIN, width: SHEET_WIDTH }),
                    paddingTop: inUnits(15.1),
                  }}
                  aria-labelledby={`${headingId}-new`}
                  data-todo-new=""
                >
                  <h3
                    id={`${headingId}-new`}
                    className="font-semibold whitespace-nowrap"
                    style={{ height: inUnits(38), fontSize: typeInUnits(9), lineHeight: 1.15 }}
                  >
                    {t("newTodos.title")}
                    <span className="text-base-content/75 font-normal"> · {t("newTodos.hint")}</span>
                  </h3>
                  <NewTodoBoxes />
                </section>
              )}
              <SheetFoot label={t("todos.doneByLegend")} people={people} />
            </SheetFrame>
          </div>
        ))}
      </SheetTable>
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
