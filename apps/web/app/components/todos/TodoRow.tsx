import type { ReactNode } from "react";
import type { TodoTickProgress } from "./TodoTick";
import type { LocalTodo } from "~/lib/todos/todos.sync";

import { todos as todoText } from "@caretook/data/i18n";
import { ListTodo, UserRound } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { QuickTags } from "~/components/tags";
import { TodoClaim } from "./TodoClaim";
import { TodoMenu } from "./TodoMenu";
import { mayAddSubtask, TodoQuickAdd } from "./TodoQuickAdd";
import { TodoRepeatMark } from "./TodoRepeatMark";
import { TodoTick } from "./TodoTick";
import { TodoPartOf, TodoProgressMark } from "./TodoTreeMarks";
import { afterMenuCloses, Badge, Highlight, ViaTag } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { todoPageState } from "~/lib/todos/todoSheets";
import type { ParsedSearch } from "@caretook/data/domain";
import {
  canCompleteTodo,
  todoState,
  assigneeLabel,
  doneText,
  dueText,
  highlightRanges,
} from "@caretook/data/domain";

/**
 * One todo: its tick (for whoever may complete it), the title (opening the
 * todo's page, for everyone), the due line (red when overdue) or the done
 * line, the repeat mark when it repeats, the assignee chip, and its tags
 * (`tagsOf`, the list's one query) as `QuickTags` (two chips, then "+N"),
 * plain chips (`tagsReadOnly`, the default but on a `card`, whose × and Add
 * tag stay); tagging is the ⋯'s Manage tags. A parent shows "n of m done" (its tick waits
 * on open subtasks); a listed subtask "Part of <parent>".
 * The `context` look is an ancestor shown only to place a
 * branch: dimmed, no tick, still a link to its page. A tree (`TodoTree`)
 * passes a `list` row `subtaskAncestors` (its ⋯'s Add subtask opens the
 * quick add's field under the title, focus in it; Escape closes it and
 * focus goes back to the ⋯), another look `addSubtask` (its inline quick
 * add: its button right-aligned at the end of the title's line, the title
 * wrapping before it; B-980), and `children`
 * (the nested list, below the row and not dimmed with it). The `card` look
 * is a Planner tree's top row, laid out like an event card; the `easy` look
 * easy mode's (the big tick and large text). With no `onTick` (easy mode's
 * Upcoming) no row has a tick. Search's rows (`list`, no tick) pass `search`
 * (the title's matches marked) and a `footer` (its notes snippet, under the
 * due line); `tagsReadOnly` shows chips only, and `data-*` props go on the
 * row's `<li>`. A writer's `list` row ends with the shared ⋯ (`TodoMenu`:
 * Add subtask, Edit, Manage tags, Reopen, Delete; B-1022). Not on a `context` row (it only places a branch),
 * nor the `card` and `easy` looks: a card is the Planner's Upcoming, whose
 * events open their own pages to change, and easy roles don't edit. Where
 * rows have ticks (`onTick`), the `list` and `card` looks show `TodoClaim` in
 * the assignee chip's place, for any role.
 */
/**
 * How a row looks per place: `list` (the Todos and todo pages), `card` (a
 * Planner tree's top row, laid out like an event), `easy` (easy mode's big
 * tick and text), `context` (a dimmed ancestor).
 */
const NO_TAGS: readonly { id: string; name: string }[] = [];

export type TodoRowLook = "list" | "card" | "easy" | "context";

/** What a row needs of a subtask's parent: its title for "Part of", its own parent for the chain. */
export type TodoParentRef = { id: string; title: string; parentId?: string | null };

/** `data-*` attributes a caller puts on the row's `<li>` (search's `data-result`, …). */
type DataHooks = { [attr: `data-${string}`]: string | undefined };

export function TodoRow({
  todo,
  nameOf,
  now,
  timeZone,
  onTick,
  busy,
  tagsOf,
  progressOf,
  parentOf,
  look = "list",
  addSubtask,
  subtaskAncestors,
  search: match,
  footer,
  tagsReadOnly = look !== "card",
  children,
  ...data
}: {
  todo: LocalTodo;
  nameOf: (userId: string) => string;
  now: number;
  timeZone: string;
  /** Ticking a row; without it no row has a tick (a list that only shows, like easy mode's Upcoming). */
  onTick?: (todo: LocalTodo, done: boolean) => void;
  busy: boolean;
  /** A todo's tags (the list's one query), for its chips. */
  tagsOf?: (todoId: string) => readonly { id: string; name: string }[] | undefined;
  /** A parent's subtask progress (the list's one progress query). */
  progressOf?: (todoId: string) => TodoTickProgress | undefined;
  /** A subtask's parent, for "Part of" (with its own `parentId`, a tree walks a split row's chain). */
  parentOf?: (parentId: string) => TodoParentRef | undefined;
  /** `list` (the default), `card` (the Planner's), `easy` (easy mode's), or `context`: a dimmed ancestor placing a branch, with no tick. */
  look?: TodoRowLook;
  /** The row's quick add (a tree's `inline` one, with `adding`), at the end of the title's line. */
  addSubtask?: ReactNode;
  /** A `list` row's chain above it (a tree's, with `adding`): its ⋯ offers Add subtask, where one may go. */
  subtaskAncestors?: readonly unknown[];
  /** Search's parsed text: the title's matches are marked. */
  search?: ParsedSearch;
  /** Under the due line (`list` look): search's notes snippet. */
  footer?: ReactNode;
  /** Its tags as chips only, whoever's looking: the default, but on a `card`. */
  tagsReadOnly?: boolean;
  /** What goes under the row in its list item: a tree's next level. */
  children?: ReactNode;
} & DataHooks) {
  const group = useGroup();
  const t = useText(todoText);
  const words = useWords();
  const { search } = useLocation();
  const context = look === "context";
  const [addingSubtask, setAddingSubtask] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const mayAdd = !!subtaskAncestors && !context && mayAddSubtask(group.role, subtaskAncestors, todo);
  // Asked again while open: back to its field once the menu has closed.
  const addSubtaskHere = () =>
    addingSubtask
      ? void afterMenuCloses(() =>
          rowRef.current?.querySelector<HTMLElement>("[data-subtask-add] input")?.focus(),
        )
      : setAddingSubtask(true);
  const mayTick =
    !!onTick && !context && canCompleteTodo({ role: group.role, userId: group.userId, todo: todo });
  const state = todoState(todo, now, timeZone);
  const assignee = assigneeLabel(todo, nameOf, words);
  const line = todo.doneAt
    ? doneText(todo, nameOf, now, timeZone, group.userId, words)
    : dueText(todo, now, timeZone, words);
  const progress = progressOf?.(todo.id);
  const parent = todo.parentId ? parentOf?.(todo.parentId) : undefined;
  const titleText = match ? (
    <Highlight text={todo.title} ranges={highlightRanges(todo.title, match)} />
  ) : (
    todo.title
  );
  const tags = (className: string) => (
    <QuickTags
      target="todo"
      recordId={todo.id}
      label={todo.title}
      createdBy={todo.createdBy}
      max={2}
      tags={tagsOf?.(todo.id) ?? NO_TAGS}
      readOnly={context || tagsReadOnly}
      className={className}
    />
  );
  const tick = mayTick && (
    <TodoTick
      title={todo.title}
      done={!!todo.doneAt}
      disabled={busy}
      progress={progress}
      showCount={false}
      large={look === "easy"}
      onChange={(done) => onTick?.(todo, done)}
    />
  );
  // With a quick add, the title and its button share one wrapping line; the
  // opened field takes the next line's whole width. Without, the title alone.
  const titleLine = (title: ReactNode) =>
    addSubtask ? (
      <div className="flex flex-wrap items-start gap-x-2" data-todo-title-line>
        {title}
        {addSubtask}
      </div>
    ) : (
      title
    );
  const assigneeBadge = (className: string, label: ReactNode) => (
    <Badge
      icon={assignee.type === "name" ? UserRound : undefined}
      className={className}
      data-todo-assignee={assignee.type}
    >
      {label}
    </Badge>
  );
  const withClaim = (badge: ReactNode) =>
    onTick && !context ? (
      <TodoClaim todo={todo} nameOf={nameOf} compact>
        {badge}
      </TodoClaim>
    ) : (
      badge
    );

  if (look === "card") {
    const overdue = state === "overdue";
    const when = overdue ? t("row.overdue") : (todo.dueTime ?? t("row.allDay"));
    const chips = tags("mt-0.5");
    // A long name wraps inside the side column rather than squeezing the title.
    const sideBadge = assigneeBadge(
      "h-auto max-w-full py-0.5 [&>svg]:shrink-0",
      <span className="min-w-0 break-words">{assignee.label}</span>,
    );
    return (
      <li {...data}>
        {/*
          Laid out like an event card (`UpcomingEntryCard`, B-636): the tick (or a
          todo icon) where an event has its kind icon, its time over the title,
          the due line when overdue, the assignee pill where an event has its
          author. The whole card opens the todo's page; the tick, "Part of" and
          the quick add sit above that link.
        */}
        <div
          className="relative isolate grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 gap-y-1 px-3 py-2"
          data-todo={todo.id}
          data-planner-todo={todo.id}
          data-todo-state={state}
          data-todo-look={look}
        >
          <Link
            to={appUrls.todo(group.id, todo.id)}
            state={todoPageState(search)}
            className="hover:bg-base-content/5 focus-visible:outline-primary absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:-outline-offset-2 focus-visible:outline-2"
            aria-label={t("row.open", { title: todo.title, line: line ?? "" })}
            data-planner-todo-open
          />
          <span className="relative z-10 flex size-6 shrink-0 items-center justify-center">
            {tick || <ListTodo className="text-muted size-5" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <p
              className={`flex items-center gap-1 text-sm whitespace-nowrap tabular-nums ${overdue ? "text-error-ink font-semibold" : "text-muted"}`}
              data-when-line
            >
              <span data-when>{when}</span>
              <TodoRepeatMark todo={todo} />
              <TodoProgressMark progress={progress} className="text-muted font-normal" />
            </p>
            {titleLine(
              <p
                className={`min-w-0 flex-1 font-semibold break-words ${todo.doneAt ? "text-faint line-through" : ""}`}
                data-todo-title
              >
                {titleText}
              </p>,
            )}
            <TodoPartOf
              groupId={group.id}
              parent={parent}
              className="text-muted relative z-10 block text-sm"
            />
            {chips}
            {overdue && line && (
              <p className="text-error-ink text-sm" data-todo-due>
                {line}
              </p>
            )}
          </div>
          {/* Above the card's link for the claim's buttons alone: the rest of the column opens the card. */}
          <div
            className="pointer-events-none relative z-10 flex max-w-[8rem] flex-col items-end justify-end [&_button]:pointer-events-auto"
            data-todo-side
          >
            {withClaim(sideBadge)}
          </div>
        </div>
        {children}
      </li>
    );
  }

  if (look === "easy") {
    return (
      <li {...data}>
        {/*
          Easy mode's (todos slice 6): the big tick, the large title opening its
          page, the due line in large text. No assignee chip or tags: the card is
          mine, and easy mode keeps to what to do and when. Without ticks in the
          list (`onTick`), no gap is kept for one.
        */}
        <div
          className="flex items-center gap-4 py-2"
          data-todo={todo.id}
          data-todo-state={state}
          data-todo-look={look}
        >
          {tick || (onTick && <span className="size-8 shrink-0" aria-hidden="true" />)}
          <div className="min-w-0 flex-1">
            {titleLine(
              <Link
                to={appUrls.todo(group.id, todo.id)}
                state={todoPageState(search)}
                className={`link link-hover block min-w-0 flex-1 text-xl font-medium break-words ${todo.doneAt ? "text-faint line-through" : ""}`}
                data-todo-title
              >
                {titleText}
              </Link>,
            )}
            <p className={`text-base ${state === "overdue" ? "text-error-ink" : "text-muted"}`}>
              {line && <span data-todo-due>{line}</span>}
              <TodoRepeatMark todo={todo} className="ms-1.5" />
              <TodoProgressMark progress={progress} className="text-muted ms-1.5" />
            </p>
            <TodoPartOf groupId={group.id} parent={parent} className="text-muted block text-base" />
          </div>
        </div>
        {children}
      </li>
    );
  }

  const chips = tags("mt-1");
  const badge = assigneeBadge("whitespace-nowrap", assignee.label);
  return (
    <li {...data}>
      <div
        ref={rowRef}
        className={`flex items-start gap-3 py-2.5 ${context ? "opacity-60" : ""}`}
        data-todo={todo.id}
        data-todo-state={state}
        data-todo-look={look}
      >
        {tick || <span className="w-6 shrink-0" aria-hidden="true" />}
        <div className="min-w-0 flex-1">
          {titleLine(
            <Link
              to={appUrls.todo(group.id, todo.id)}
              // The page's way back keeps the list's chip.
              state={todoPageState(search)}
              className={`link-hover block min-w-0 flex-1 font-medium break-words ${todo.doneAt ? "text-faint line-through" : ""}`}
              data-todo-title
            >
              {titleText}
            </Link>,
          )}
          {mayAdd && addingSubtask && (
            <TodoQuickAdd
              parent={todo}
              ancestors={subtaskAncestors}
              form="compact"
              open
              onClose={() => {
                setAddingSubtask(false);
                rowRef.current?.querySelector<HTMLElement>("[data-todo-menu]")?.focus();
              }}
              className="mt-1"
            />
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {line && (
              <span className={state === "overdue" ? "text-error-ink" : "text-muted"} data-todo-due>
                {line}
              </span>
            )}
            <TodoRepeatMark todo={todo} className="text-muted" />
            <TodoProgressMark progress={progress} className="text-muted" />
            {withClaim(badge)}
            <ViaTag via={todo.via} />
          </div>
          {footer}
          <TodoPartOf groupId={group.id} parent={parent} className="text-muted mt-0.5 block text-sm" />
          {chips}
        </div>
        {!context && group.canWrite && (
          // `-my-1` keeps it to the title's line.
          <div className="-my-1 flex shrink-0 flex-col items-end" data-todo-actions="">
            <TodoMenu todo={todo} onAddSubtask={mayAdd ? addSubtaskHere : undefined} />
          </div>
        )}
      </div>
      {children}
    </li>
  );
}
