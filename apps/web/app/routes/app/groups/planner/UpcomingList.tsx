import type { ReactNode } from "react";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { CardActions } from "./UpcomingCardItem";
import type { UpcomingListData } from "./useUpcomingData";
import type { LocalTodo } from "~/lib/todos/todos.sync";
import type { TodoTreeNode } from "~/lib/todos/todoTreeView";

import { planner } from "@caretook/data/i18n";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router";
import {
  CancelEventDialog,
  useEntryRemoval,
  useEventCancel,
  useEventReschedule,
  useRemindMe,
  useSeriesScope,
} from "~/components/entry";
import {
  allDone,
  hasTicked,
  TodoTree,
  useFoldFrom,
  useTickHold,
  useTodoTick,
  withTicked,
} from "~/components/todos";
import { EmptyState, Message, TITLE_DAY } from "~/components/ui";
import { useVisitPrep } from "~/components/visitPrep";
import { firstOf, useFirstRows } from "~/lib/core/firstRows";
import { useText } from "~/lib/i18n/useText";
import { appUrls } from "~/lib/app-shell/appUrls";
import { ONLY_THIS_VISIT_STATE } from "~/lib/appointments/seriesScope";
import { plannerReturnState } from "~/lib/appointments/plannerReturn";
import { useGroup } from "~/lib/app-shell/group";
import { isPlannerTree } from "~/lib/todos/plannerTodos";
import { upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { UpcomingCardItem } from "./UpcomingCardItem";
import { usePlannerOpener } from "./usePlannerOpener";

/** The least a row takes, px: a todo with a due line. */
const ROW_LEAST = 72;

const LIST_CLASS = "rounded-box border-base-300 bg-base-100 divide-base-200 divide-y overflow-hidden border";

/**
 * Upcoming's (or the Past tab's) items, a section per day under a sticky
 * heading ("Now", "Today", "Tomorrow", "Friday, Nov 27"), with `empty`
 * when there are none. `children` comes after the last section (the Past
 * tab's paging). Each event is the entry display's Planner look
 * (`UpcomingEntryCard`): this list works out its place, Call and Directions
 * (the footer), rescheduled link and return state, and passes its ⋯
 * callbacks. Each shows its tags (`RowTags`: two chips,
 * then "+N", and Add tag for whoever may tag it). Each has a ⋯ menu: for
 * writers, Prepare for an
 * upcoming appointment, Reschedule, then Cancel or Undo cancel for events,
 * Print, Copy link, then Delete, with one Cancel confirm for the list (Delete acts at
 * once, with the toast's Undo: `useEntryRemoval`); for viewers, Print and Copy link. A series visit's Edit, Reschedule, Cancel and Delete
 * ask Only this visit or This and later visits first (`useSeriesScope`).
 * The Planner tab's sections can also hold todo trees, one per day
 * (`plannerDayTrees`): the shared `TodoTree` in the Todos list's look (its
 * due line keeps the time, the assignee's avatar, writers' ⋯ with Add
 * subtask), its steps indented under its top row; a step due before its
 * top-level todo shows under its dimmed ancestors. With subtasks on their own (`data.parentOf`)
 * each tree is one todo, a subtask's row with its "Part of" line. One tick for the list
 * (Undo in the shared toast).
 * An upcoming event shows its people and the roles it needs on one line
 * (`CardPeople`: counts and avatars, and one control for the open roles),
 * which any member may take, the easy roles too.
 * Opened by a tap, it draws a screenful first, then the rest (`useFirstRows`).
 * `readOnly` (the easy roles' Planner): no ⋯ menus, no filter links, and tags as chips only.
 */
export function UpcomingList({
  data,
  groupId,
  label,
  empty,
  children,
  readOnly = false,
}: {
  data: UpcomingListData;
  groupId: string;
  /** The list's name for screen readers ("Upcoming", "Past"). */
  label: string;
  empty: string;
  children?: ReactNode;
  /** Only the rows: no menus or filter links (the easy roles). */
  readOnly?: boolean;
}) {
  const { canWrite, userId } = useGroup();
  const t = useText(planner);
  const todoNameOf = (id: string) => (id === userId ? t("names.you") : data.nameOf(id));
  const cancelling = useEventCancel();
  const rescheduling = useEventReschedule(groupId, canWrite);
  const remind = useRemindMe(groupId);
  const tick = useTodoTick(groupId);
  // A ticked todo's tree holds, done, then folds away (B-2427): Upcoming lists only open todos.
  const tickHold = useTickHold(groupId, data.sections);
  const { ticked } = tickHold;
  const sections = useMemo(
    () =>
      ticked.size
        ? tickHold.shown.map((section) => ({
            ...section,
            items: section.items.map((item) =>
              isPlannerTree(item) && hasTicked(item.tree, ticked)
                ? { ...item, tree: withTicked(item.tree, ticked) }
                : item,
            ),
          }))
        : tickHold.shown,
    [tickHold.shown, ticked],
  );
  // A tree leaves only once a tick here left nothing in it open (a step's tick under an open parent stays).
  const leaves = (tree: TodoTreeNode<LocalTodo>) =>
    ticked.size > 0 && hasTicked(tree, ticked) && allDone(tree);
  const first = useFirstRows(ROW_LEAST);
  const drawn = firstOf(
    sections,
    first,
    (section) => section.items.length,
    (section, count) => ({ ...section, items: section.items.slice(0, count) }),
  );
  const listRef = useRef<HTMLElement>(null);
  useFoldFrom(listRef, tickHold.leaving);
  const removal = useEntryRemoval();
  const scope = useSeriesScope(canWrite);
  const navigate = useNavigate();
  // The entry page goes back to this tab (B-690).
  const opener = usePlannerOpener(false);
  const prep = useVisitPrep(groupId, canWrite, { openAfter: true, openState: plannerReturnState(opener) });
  // What a writer's ⋯ does (Print and Copy link are the menu's own, for every role): one set of
  // functions for every card, reading the hooks' latest, so a list render hands the cards nothing new.
  const handlers = { navigate, groupId, opener, prep, remind, cancelling, rescheduling, scope, removal };
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  const actions = useMemo<CardActions>(
    () => ({
      edit: (entry) => {
        const { scope, navigate, groupId, opener } = latest.current;
        scope.ask(entry, "edit", {
          only: () =>
            void navigate(appUrls.entry(groupId, entry.id), {
              state: plannerReturnState(opener, ONLY_THIS_VISIT_STATE),
            }),
        });
      },
      prepare: (entry) => latest.current.prep.ask(entry),
      remind: (entry) => latest.current.remind.ask({ id: entry.id, title: upcomingTitle(entry) }),
      cancel: (entry) => {
        const { scope, cancelling } = latest.current;
        scope.ask(entry, "cancel", { only: () => cancelling.ask(entry.id) });
      },
      uncancel: (entry) => latest.current.cancelling.undo(entry.id),
      reschedule: (entry) => {
        const { scope, rescheduling } = latest.current;
        scope.ask(entry, "reschedule", { only: () => rescheduling.ask(entry) });
      },
      remove: (entry) => {
        const { scope, removal } = latest.current;
        scope.ask(entry, "delete", { only: () => void removal.remove(entry) });
      },
    }),
    [],
  );
  const cardOf = (entry: TimelineEntry) => (
    <UpcomingCardItem
      key={entry.id}
      entry={entry}
      now={data.now}
      canWrite={canWrite}
      readOnly={readOnly}
      authorName={data.nameOf(entry.createdBy)}
      authorImage={data.imageOf(entry.createdBy)}
      contacts={data.contactsOf(entry.id)}
      people={data.peopleOf?.(entry)}
      memberRows={data.memberRows}
      roleNames={data.roleNames}
      rescheduled={data.rescheduledOf(entry)}
      tags={data.tagsOf("entry", entry.id)}
      opener={opener}
      actions={actions}
    />
  );

  return (
    <section
      ref={listRef}
      aria-labelledby="upcoming-list-heading"
      className="space-y-4"
      data-upcoming-list
      data-todos-leaving={tickHold.leaving ? "" : undefined}
    >
      <h2 id="upcoming-list-heading" className="sr-only">
        {label}
      </h2>
      {(removal.error || cancelling.error || scope.error || tick.error) && (
        <Message tone="error">{removal.error ?? cancelling.error ?? scope.error ?? tick.error}</Message>
      )}
      {sections.length === 0 && <EmptyState data-empty="">{empty}</EmptyState>}
      {drawn.map((section) => (
        <section
          key={section.key}
          aria-labelledby={`day-${section.key}`}
          data-day={section.key}
          // A day of only what's leaving folds with it.
          data-ticked-out={
            ticked.size && section.items.every((item) => isPlannerTree(item) && leaves(item.tree))
              ? ""
              : undefined
          }
        >
          <h3
            id={`day-${section.key}`}
            className={`${TITLE_DAY} bg-base-200/95 text-base-content sticky top-(--app-header-h) z-10 -mx-1 px-1 py-2 backdrop-blur`}
          >
            {section.label}
          </h3>
          <ol className={LIST_CLASS}>
            {section.items.map((entry) =>
              isPlannerTree(entry) ? (
                // Padded as the day's event cards are.
                <li
                  key={entry.key}
                  className="px-3"
                  data-planner-tree={entry.key}
                  data-ticked-out={leaves(entry.tree) ? "" : undefined}
                >
                  <TodoTree
                    trees={[entry.tree]}
                    planner
                    adding={!readOnly}
                    nameOf={todoNameOf}
                    imageOf={data.imageOf}
                    now={data.now.getTime()}
                    timeZone={data.todoZone ?? "UTC"}
                    onTick={(todo, done) =>
                      tickHold.hold(todo, done, () => (done ? tick.complete(todo) : tick.reopen(todo)))
                    }
                    busy={tick.busy}
                    tagsOf={(id) => data.tagsOf("todo", id)}
                    progressOf={data.progressOf}
                    parentOf={data.parentOf}
                  />
                </li>
              ) : (
                cardOf(entry)
              ),
            )}
          </ol>
        </section>
      ))}
      {first === Infinity && children}
      <CancelEventDialog open={cancelling.asking} onConfirm={cancelling.confirm} onClose={cancelling.close} />
      {rescheduling.sheet}
      {remind.sheet}
      {scope.element}
      {prep.sheet}
    </section>
  );
}
