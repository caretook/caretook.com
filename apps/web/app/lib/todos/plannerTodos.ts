import type { TimedEntry } from "../appointments/upcoming";
import type { UpcomingSection } from "../appointments/upcomingDays";
import type { TodoTree, TodoTreeNode, TreeTodo } from "./todoTreeView";

import { dayWords } from "../core/format";
import { localeFor } from "../i18n/locale";
import { activeLanguage } from "../i18n/text";
import { NOW_KEY } from "../appointments/upcomingDays";
import { doneTreePage, newestDone, todoDayOf, todoDayTrees } from "./todoTreeView";
import type { TodoRuleFields } from "@caretook/data/domain";
import { localDate, todoOrder, todoState, dayLabel, startOfDay, zonedInstant } from "@caretook/data/domain";

// Open todos with a due day in the Planner, as day trees under their day
// among the appointments. Worked out, never written:
// completing a todo drops it out. Due days and times are wall-clock in the
// recipient's zone (`todoState`); the Planner's days are the viewer's, so a
// timed todo is placed by the moment it falls, an all-day one by its own
// day (as all-day entries are). The Past tab's todos are the done trees,
// each on the day it was completed. Pure; web:unit tests it.

/**
 * One day's tree as a Planner item (`plannerDayTrees`):
 * `todo`, `state` and `at` are its lead's, the open todo the day is about
 * (the top-level todo on its own day, else the most urgent step due then),
 * so it's placed and ranked as that todo would be. A done tree on the Past
 * tab (`pastDoneTrees`) is `done`: `todo` its top, `at` its newest completion.
 */
export type PlannerTree<T extends TodoRuleFields = TodoRuleFields> = {
  type: "dueTree";
  /** `tree:<top id>:<day>`: unique in the list. */
  key: string;
  todo: T;
  state: "overdue" | "today" | "upcoming" | "done";
  /** The moment a timed lead falls (ISO 8601), or null for an all-day one; done: its newest completion. */
  at: string | null;
  /** "YYYY-MM-DD", or "overdue": the day view it was cut for (`todoDayTrees`); done: the day it was completed. */
  day: string;
  tree: TodoTree<T>;
};

/** Anything the Planner lists with day trees merged in. */
export type WithTrees<T, K extends TodoRuleFields = TodoRuleFields> = T | PlannerTree<K>;

export const isPlannerTree = <T extends object, K extends TodoRuleFields>(
  item: T | PlannerTree<K>,
): item is PlannerTree<K> => "type" in item && item.type === "dueTree";

/**
 * Whether the Planner lists a todo due on `day` (`todoDayOf`): overdue
 * always, a day up to `through` ("YYYY-MM-DD"; left out, any day), never an
 * undated or done one (null).
 */
export const isPlannerDay = (day: string | null, through?: string): day is string =>
  !!day && (day === "overdue" || !through || day <= through);

/**
 * The Planner's todos as trees: one item per day tree
 * (`todoDayTrees`) instead of one per todo, in `todoOrder` of their leads.
 * `trees` are `todoTrees`' (a match predicate's context rows never place a
 * tree). A tree goes under each day one of its open shown todos is due
 * (`todoDayOf`): on the top-level todo's own day the whole tree, on a step's
 * day that step's branch under its dimmed ancestors, and overdue steps'
 * branches with the overdue items. An undated tree with no dated step gives
 * nothing. `through` ("YYYY-MM-DD") drops the days after it (the Planner's
 * horizon); overdue is always kept.
 */
export const plannerDayTrees = <T extends TreeTodo>(
  trees: readonly TodoTree<T>[],
  now: Date | number,
  timeZone: string,
  { through }: { through?: string } = {},
): PlannerTree<T>[] => {
  const items = trees.flatMap((tree) => {
    const days = new Set<string>();
    const visit = (node: TodoTreeNode<T>) => {
      const day = node.context ? null : todoDayOf(node.todo, now, timeZone);
      if (isPlannerDay(day, through)) days.add(day);
      node.children.forEach(visit);
    };
    visit(tree);
    return [...days].flatMap((day) =>
      todoDayTrees([tree], day, now, timeZone).flatMap((cut) => {
        const lead = cut.lead;
        const state = lead && todoState(lead, now, timeZone);
        if (!lead?.dueOn || (state !== "overdue" && state !== "today" && state !== "upcoming")) return [];
        const at = lead.dueTime ? zonedInstant(lead.dueOn, lead.dueTime, timeZone).toISOString() : null;
        const key = `tree:${tree.todo.id}:${day}`;
        return [{ type: "dueTree" as const, key, day, tree: cut, todo: lead, state, at }];
      }),
    );
  });
  const byLead = new Map(items.map((item) => [item.todo.id, item]));
  return todoOrder(
    items.map((item) => item.todo),
    now,
    timeZone,
  ).map((lead) => byLead.get(lead.id)!);
};

/**
 * The Past tab's todos: the done trees (`doneTreePage`'s: a done top-level
 * todo with its done steps; a done step of an open tree stays struck in
 * that tree, which Upcoming lists), one item each, newest completion first,
 * on the day its newest shown completion falls where the viewer is
 * (`viewerZone`). `matches` is `todoTrees`' (ancestors kept as context).
 * Open todos, overdue ones too, are Upcoming's.
 */
export const pastDoneTrees = <T extends TreeTodo>(
  done: readonly T[],
  now: Date | number,
  timeZone: string,
  viewerZone: string,
  matches?: (todo: T) => boolean,
): PlannerTree<T>[] =>
  doneTreePage(done, { now, timeZone, matches, limit: Infinity }).trees.flatMap((tree) => {
    const at = newestDone(tree);
    if (!at) return [];
    const day = localDate(at, viewerZone);
    return [
      {
        type: "dueTree" as const,
        key: `done:${tree.todo.id}`,
        todo: tree.todo,
        state: "done",
        at,
        day,
        tree,
      },
    ];
  });

/**
 * Whether todos show with these filters: only unfiltered (a kind filter is
 * an event kind, and an author filter is about who
 * wrote an entry).
 */
export const showsTodos = ({ kind, author }: { kind?: string | null; author?: string | null }) =>
  !kind && !author;

/** A day tree, merged into the Planner's days. */
type Due = PlannerTree;
type Listed = TimedEntry | Due;

const isDue = (item: Listed): item is Due => "type" in item && item.type === "dueTree";

/**
 * Where an item sits in its day: overdue todos first, then all-day entries,
 * then all-day todos, then timed items (timed entries and todos) by
 * the moment they fall.
 */
const rank = (item: Listed): { group: number; ms: number } => {
  if (isDue(item)) {
    if (item.state === "overdue") return { group: 0, ms: 0 };
    return item.at ? { group: 3, ms: Date.parse(item.at) } : { group: 2, ms: 0 };
  }
  return item.allDay ? { group: 1, ms: 0 } : { group: 3, ms: Date.parse(item.occurredAt) };
};

/** True when `item` goes after a todo ranked `todo` (on a tie the todo comes after). */
const goesAfter = (todo: { group: number; ms: number }, item: Listed) => {
  const other = rank(item);
  return other.group > todo.group || (other.group === todo.group && todo.group === 3 && other.ms > todo.ms);
};

/**
 * The Planner's sections (`upcomingSections`) with
 * `todos` in them. An overdue todo is listed under today, first; never under
 * "Now", which is for appointments in progress. A timed todo goes under the
 * day it falls on where the viewer is, by its time; an all-day one under its
 * due day (today at the earliest), after the day's all-day entries. A day
 * with only todos gets its own section, in day order. `todos` come in
 * `todoOrder` and keep it among themselves. Day trees (`plannerDayTrees`)
 * are placed the same way, by their lead.
 */
export function withDueTodos<T extends Listed, D extends Due>(
  sections: readonly UpcomingSection<T>[],
  todos: readonly D[],
  now: Date,
  viewerZone: string,
  todoZone: string,
  locale?: string,
  language = activeLanguage(),
): UpcomingSection<T | D>[] {
  const out: UpcomingSection<T | D>[] = sections.map((s) => ({ ...s, items: [...s.items] }));
  const today = localDate(now, viewerZone);
  const nowIso = now.toISOString();
  for (const todo of todos) {
    // The day's key, and a moment on it with the zone to label it in.
    let key: string;
    let on: [string, string];
    if (todo.state === "overdue") {
      key = today;
      on = [nowIso, viewerZone];
    } else if (todo.at) {
      key = localDate(todo.at, viewerZone);
      on = [todo.at, viewerZone];
    } else {
      const dueOn = todo.todo.dueOn!;
      key = dueOn > today ? dueOn : today;
      on = key === today ? [nowIso, viewerZone] : [startOfDay(key, todoZone).toISOString(), todoZone];
    }
    let section = out.find((s) => s.key === key);
    if (!section) {
      section = {
        key,
        label: dayLabel(on[0], on[1], now, locale ?? localeFor(language), dayWords(language)),
        items: [],
      };
      const index = out.findIndex((s) => s.key !== NOW_KEY && s.key > key);
      if (index === -1) out.push(section);
      else out.splice(index, 0, section);
    }
    const placed = rank(todo);
    const index = section.items.findIndex((item) => goesAfter(placed, item));
    if (index === -1) section.items.push(todo);
    else section.items.splice(index, 0, todo);
  }
  return out;
}

/** When a Past item happened: an entry's start, a done tree's newest completion. */
const pastMs = (item: Listed) => (isDue(item) ? Date.parse(item.at ?? "") : Date.parse(item.occurredAt));

/**
 * The Past tab's sections (`pastSections`, newest day first) with done trees
 * (`pastDoneTrees`, newest first) on their days, each before the items that
 * happened before its completion. A day of only todos gets its own section,
 * in day order. `since` ("YYYY-MM-DD") drops the trees from before it: the
 * events' pages reach no further back yet.
 */
export function withPastTodos<T extends Listed, D extends Due>(
  sections: readonly UpcomingSection<T>[],
  trees: readonly D[],
  now: Date,
  viewerZone: string,
  since?: string,
  locale?: string,
  language = activeLanguage(),
): UpcomingSection<T | D>[] {
  const out: UpcomingSection<T | D>[] = sections.map((s) => ({ ...s, items: [...s.items] }));
  for (const tree of trees) {
    if (since && tree.day < since) continue;
    let section = out.find((s) => s.key === tree.day);
    if (!section) {
      section = {
        key: tree.day,
        label: dayLabel(tree.at ?? "", viewerZone, now, locale ?? localeFor(language), dayWords(language)),
        items: [],
      };
      const index = out.findIndex((s) => s.key < tree.day);
      if (index === -1) out.push(section);
      else out.splice(index, 0, section);
    }
    const ms = pastMs(tree);
    const index = section.items.findIndex((item) => pastMs(item) < ms);
    if (index === -1) section.items.push(tree);
    else section.items.splice(index, 0, tree);
  }
  return out;
}
