import type { ReactNode } from "react";
import type { TodoTickProgress } from "./TodoTick";
import type { GuideIndent } from "./todoGuides";
import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { QuickAddLink } from "./TodoQuickAdd";
import type { StepPlace } from "./TodoMenu";

import { useRef, useState } from "react";
import { Link } from "react-router";
import { RowEnd } from "~/components/entry/RowEnd";
import { QuickTags } from "~/components/tags";
import { TodoAssignee } from "./TodoAssignee";
import { TodoClaim } from "./TodoClaim";
import { TodoMenu } from "./TodoMenu";
import { mayAddSubtask, TodoQuickAdd } from "./TodoQuickAdd";
import { TodoRepeatMark } from "./TodoRepeatMark";
import { TodoTick } from "./TodoTick";
import { TodoPartOf, TodoProgressMark } from "./TodoTreeMarks";
import { TickBox } from "./TickBox";
import { GUIDE_INDENT, guideIndent, STEP_LINE, stepElbow, stepsBelow } from "./todoGuides";
import { Highlight, ViaTag } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useWords } from "~/lib/i18n/useWords";
import { useTodoLinkState } from "~/lib/todos/todoOrigin";
import type { ParsedSearch } from "@caretook/data/domain";
import {
  canCompleteTodo,
  todoState,
  assigneeLabel,
  doneText,
  dueText,
  highlightRanges,
  isOwnTodoClaim,
} from "@caretook/data/domain";

/**
 * One todo: its tick (for whoever may complete it), the title (opening the
 * todo's page, for everyone), the due line (red when overdue; its time when
 * it has one) or the done line, the repeat mark when it repeats, its tags
 * (`tagsOf`, the list's one query) as `QuickTags` (two chips, then "+N"),
 * plain chips unless `tagsReadOnly` is false; tagging is the ⋯'s Manage tags, and
 * last the assignee (`TodoAssignee`: the member's avatar, named for them) at the
 * row's bottom right, the shared row end (`RowEnd`) as on the Planner's event
 * cards, with no author avatar. A claim control or "Unassigned", wider than an
 * avatar, shares the row's last text line there, or wraps below it. A parent shows "n of m done" (its tick waits
 * on open subtasks); a listed subtask "Part of <parent>".
 * The `context` look is an ancestor shown only to place a
 * branch: dimmed, no tick, still a link to its page. A tree (`TodoTree`)
 * passes a `list` row `subtaskAncestors` (its ⋯'s Add step opens the
 * quick add as a new step at the end of its steps, focus in it; Escape closes
 * it and focus goes back to the ⋯; B-2385), an `easy` row `addSubtask` (its
 * inline quick add: its button right-aligned at the end of the title's line,
 * the title wrapping before it; B-980), and `children` (its steps' `<li>`s,
 * which the row lists below itself at `stepsLevel`, not dimmed with it). The `easy` look
 * is easy mode's (the big tick and large text). With no `onTick` (easy mode's
 * Upcoming) no row has a tick. Search's matched rows pass `search`
 * (the title's matches marked) and a `footer` (its notes snippet, under the
 * due line); `data-*` props go on the
 * row's `<li>`, and `planner` marks a Planner day's row (`data-planner-todo`).
 * A writer's `list` row ends with the shared ⋯ (`TodoMenu`:
 * Add subtask, Edit, Manage tags, a step's Move up and down, Reopen, Delete; B-1022), the Todos list's
 * and Upcoming's alike. Not on a `context` row (it only places a branch),
 * nor the `easy` look: easy roles don't edit. A linked list (an entry's
 * Todos) puts its own control for a row (`action`: Remove the link) just
 * before the ⋯, and has its steps' quick adds link them there too (`link`). Where
 * rows have ticks (`onTick`), the `list` look shows `TodoClaim` in
 * the assignee's place, for any role; with `fill` (an entry's and a todo's
 * page) writers' "Fill it" beside "I'll take it". The ⋯ stays at the top right.
 */
const NO_TAGS: readonly { id: string; name: string }[] = [];

/**
 * How a row looks per place: `list` (the Todos and todo pages, the Planner),
 * `easy` (easy mode's big tick and text), `context` (a dimmed ancestor).
 */
export type TodoRowLook = "list" | "easy" | "context";

/** What a row needs of a subtask's parent: its title for "Part of", its own parent for the chain. */
export type TodoParentRef = { id: string; title: string; parentId?: string | null };

/** `data-*` attributes a caller puts on the row's `<li>` (search's `data-result`, …). */
export type DataHooks = { [attr: `data-${string}`]: string | undefined };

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
  tagsReadOnly = true,
  planner = false,
  imageOf,
  step,
  easyContext = false,
  children,
  stepsLevel,
  tickDelayMs,
  link,
  action,
  place,
  fill = false,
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
  /** `list` (the default), `easy` (easy mode's), or `context`: a dimmed ancestor placing a branch, with no tick. */
  look?: TodoRowLook;
  /** The row's quick add (a tree's `inline` one, with `adding`), at the end of the title's line. */
  addSubtask?: ReactNode;
  /** A `list` row's chain above it (a tree's, with `adding`): its ⋯ offers Add subtask, where one may go. */
  subtaskAncestors?: readonly unknown[];
  /** Search's parsed text: the title's matches are marked. */
  search?: ParsedSearch;
  /** Under the due line (`list` look): search's notes snippet. */
  footer?: ReactNode;
  /** Its tags as chips only, whoever's looking: the default. */
  tagsReadOnly?: boolean;
  /** A Planner day's row: `data-planner-todo` on it. */
  planner?: boolean;
  /** A member's picture, for the assignee's avatar. */
  imageOf?: (userId: string) => string | null | undefined;
  /**
   * A step under its parent in a tree: its parent's indent, for the guide
   * line's curve in to its tick (`todoGuides`). A `list` step's claim control
   * sits under its text, not at the right.
   */
  step?: GuideIndent;
  /** A `context` row in an easy tree: easy mode's size, dimmed, so it lines up with the rows under it. */
  easyContext?: boolean;
  /** What goes under the row in its list item: a tree's next level. */
  children?: ReactNode;
  /** Its steps' depth (`data-todo-level`). */
  stepsLevel?: number;
  /** Ticked with its parent: its place in the run down the tree (`TickBox`'s `delayMs`). */
  tickDelayMs?: number;
  /** A linked list's: a step added here is linked there too, so it lists there. */
  link?: QuickAddLink;
  /** A linked list's own control for a row, before the ⋯ (`list` look): an entry's Remove. */
  action?: (todo: LocalTodo) => ReactNode;
  /** A step's place among its shown siblings (a tree's): its ⋯'s Move up and Move down. */
  place?: StepPlace;
  /** Its claim offers writers "Fill it" too (`TodoClaim`'s `fill`): the todos an entry's or a todo's page lists. */
  fill?: boolean;
} & DataHooks) {
  const group = useGroup();
  const words = useWords();
  const linkState = useTodoLinkState();
  const context = look === "context";
  const [addingSubtask, setAddingSubtask] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const mayAdd = !!subtaskAncestors && !context && mayAddSubtask(group.role, subtaskAncestors, todo);
  // Its ⋯'s Add step is disabled while the field is open (`TodoMenu`'s `addingSubtask`).
  const addSubtaskHere = () => setAddingSubtask(true);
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
      busy={busy}
      delayMs={tickDelayMs}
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
  const withClaim = (badge: ReactNode, underText = false) =>
    onTick && !context ? (
      <TodoClaim
        todo={todo}
        nameOf={nameOf}
        compact
        fill={fill}
        className={underText ? "justify-start" : "justify-end"}
      >
        {badge}
      </TodoClaim>
    ) : (
      badge
    );

  // Easy mode's size: its own rows, and a context row in its tree.
  const easy = look === "easy" || (context && easyContext);
  // A context row in a list with ticks: a greyed tick, never ticked here (it
  // only places its branch), so the line drops from a tick like every row's.
  const placeTick = context && onTick && (
    <TickBox
      greyed
      large={easy}
      checked={!!todo.doneAt}
      disabled
      readOnly
      tabIndex={-1}
      aria-hidden="true"
      data-todo-place-tick=""
    />
  );
  // The tree's guide lines (`todoGuides`): on to the next step, the curve in
  // to this one's tick, and down from under it to its own steps.
  const indent = guideIndent(easy ? "easy" : look, !!onTick);
  // Add step's field, as the last of its steps (B-2385).
  const newStep = mayAdd && addingSubtask && (
    <li className={STEP_LINE[indent]} data-todo-new-step="">
      <div className={`py-2.5 ${stepElbow(indent, false)}`}>
        <TodoQuickAdd
          parent={todo}
          ancestors={subtaskAncestors}
          link={link}
          form="compact"
          open
          onClose={() => {
            setAddingSubtask(false);
            rowRef.current?.querySelector<HTMLElement>("[data-todo-menu]")?.focus();
          }}
        />
      </div>
    </li>
  );
  const steps = (children || newStep) && (
    // To the row's text, the guide line at its tick's centre (`todoGuides`).
    <ul className={GUIDE_INDENT[indent]} data-todo-level={stepsLevel}>
      {children}
      {newStep}
    </ul>
  );
  const guide = {
    li: step ? STEP_LINE[step] : undefined,
    row: `${step ? stepElbow(step, easy) : ""} ${steps ? stepsBelow(indent) : ""}`,
  };

  if (easy) {
    return (
      <li {...data} className={guide.li}>
        {/*
          Easy mode's (todos slice 6): the big tick, the large title opening its
          page, the due line in large text. No assignee chip or tags: the card is
          mine, and easy mode keeps to what to do and when. Without ticks in the
          list (`onTick`), no gap is kept for one.
        */}
        <div
          className={`flex items-center gap-4 py-2 ${context ? "opacity-60" : ""} ${guide.row}`}
          data-todo={todo.id}
          data-todo-state={state}
          data-todo-look={look}
        >
          {tick || placeTick || (onTick && <span className="size-8 shrink-0" aria-hidden="true" />)}
          <div className="min-w-0 flex-1">
            {titleLine(
              <Link
                to={appUrls.todo(group.id, todo.id)}
                state={linkState}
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
        {steps}
      </li>
    );
  }

  const rowAction = action?.(todo);
  const badge = <TodoAssignee assignee={assignee} imageOf={imageOf} />;
  // A done todo nobody had: "Unassigned" says nothing there, so no line at all (B-2471).
  const showsWho = !(todo.doneAt && assignee.type === "none");
  // A lone avatar (an assignee, and no claim control: "I'll take it" or my
  // claim's chip) sits under the ⋯ beside the text, as on the timeline's rows
  // (`ENTRY_GRID`), so it adds height only when the text is shorter.
  const lone =
    assignee.type !== "none" && !(onTick && !context && !todo.doneAt && isOwnTodoClaim(todo, group.userId));
  // A claim control or "Unassigned" is wider: it shares the last text line,
  // which then runs on under the ⋯, so the title keeps its width. A step's
  // sits under its own text instead.
  const joins = !lone && !step && showsWho;
  // The lines under the title, in order, each with its gap above it. The due
  // line is always there (empty with nothing to say), so there's always a last one.
  const lines: { key: string; gap: string; node: ReactNode }[] = [
    {
      key: "due",
      gap: "mt-0.5",
      node: (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {line && (
            <span className={state === "overdue" ? "text-error-ink" : "text-muted"} data-todo-due>
              {line}
            </span>
          )}
          <TodoRepeatMark todo={todo} className="text-muted" />
          <TodoProgressMark progress={progress} className="text-muted" />
          <ViaTag via={todo.via} />
        </div>
      ),
    },
  ];
  // A step's claim, or "Unassigned", under its own text, so it reads as the step's.
  if (step && !lone && showsWho) lines.push({ key: "who", gap: "mt-1", node: withClaim(badge, true) });
  if (footer) lines.push({ key: "footer", gap: "", node: footer });
  if (parent)
    lines.push({
      key: "partOf",
      gap: "mt-0.5",
      node: <TodoPartOf groupId={group.id} parent={parent} className="text-muted block text-sm" />,
    });
  if (tagsOf?.(todo.id)?.length || !(context || tagsReadOnly))
    lines.push({ key: "tags", gap: "mt-1", node: tags("") });
  const last = joins ? lines.pop() : undefined;
  return (
    <li {...data} className={guide.li}>
      <div
        ref={rowRef}
        className={`py-2.5 ${context ? "opacity-60" : ""} ${guide.row}`}
        data-todo={todo.id}
        data-planner-todo={planner ? todo.id : undefined}
        data-todo-state={state}
        data-todo-look={look}
      >
        <div
          className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 ${lone ? "gap-y-2.5" : ""}`}
        >
          {tick || placeTick || <span className="w-6 shrink-0" aria-hidden="true" />}
          <div className={`min-w-0 ${lone ? "row-span-2" : ""}`}>
            {titleLine(
              <Link
                to={appUrls.todo(group.id, todo.id)}
                // The page's way back keeps the list's chip.
                state={linkState}
                className={`link-hover block min-w-0 flex-1 font-medium break-words ${todo.doneAt ? "text-faint line-through" : ""}`}
                data-todo-title
              >
                {titleText}
              </Link>,
            )}
            {lines.map(({ key, gap, node }) => (
              <div key={key} className={gap}>
                {node}
              </div>
            ))}
          </div>
          {!context && (group.canWrite || rowAction) && (
            // `-my-1` keeps it to the title's line; `-me-2`, as the entries' ⋯
            // (`EntryAside`): its dots as far from the right edge as the tick from the left.
            <div
              // Over a claim control it keeps a lone avatar's 10px clear (6px here, 4px above that line).
              className={`col-start-3 row-start-1 -my-1 -me-2 flex shrink-0 items-start justify-end gap-1 ${joins ? "pb-1.5" : ""}`}
              data-todo-actions=""
            >
              {rowAction}
              {group.canWrite && (
                <TodoMenu
                  todo={todo}
                  onAddSubtask={mayAdd ? addSubtaskHere : undefined}
                  addingSubtask={addingSubtask}
                  place={place}
                />
              )}
            </div>
          )}
          {/* The row's bottom right, under the ⋯: who has it, beside the text. */}
          {lone && <RowEnd className="col-start-3 row-start-2 -me-2 self-end">{withClaim(badge)}</RowEnd>}
          {/* The last text line and the claim, or "Unassigned": level at the bottom, the claim below when both don't fit. */}
          {joins && (
            <div className="col-span-2 col-start-2 row-start-2 mt-1 -me-2 flex min-w-0 flex-wrap items-end gap-x-2 gap-y-1">
              <div className="max-w-[calc(100%-0.5rem)] min-w-0">{last?.node}</div>
              <RowEnd className="ms-auto max-w-full">{withClaim(badge)}</RowEnd>
            </div>
          )}
        </div>
      </div>
      {steps}
    </li>
  );
}
