import type { Words } from "@caretook/data/i18n";
import type { HeldTodo, TodoRuleFields } from "@caretook/data/domain";
import { holderIdOf, todoState } from "@caretook/data/domain";
import { todos as todoText } from "@caretook/data/i18n";
import { activeWords } from "~/lib/i18n/useWords";

// The timeline's todo strip: one line, there while the group has open todos
// overdue or due today. Which todo it names (`todoStrip`) and what it says
// (`todoStripText`). It counts the whole group's todos; mine come first in
// the wording. A subtask (a step) counts and is named like any todo: one line
// has no room for its tree, so the strip names the due step itself and its
// link opens the Todos page, where the tree shows (the one
// exception to trees everywhere). Pure; web:unit tests it.

/** `overdue`: red, something is late; `today`: amber, due today and nothing late. */
export type TodoStripState = "overdue" | "today";

export type TodoStrip<T extends TodoRuleFields = TodoRuleFields> = {
  state: TodoStripState;
  /** The todo the line names. */
  todo: T;
  /** Whether it's assigned to me (the link then opens the list on Mine). */
  mine: boolean;
  /** Other open todos overdue or due today. */
  more: number;
  /** How many open todos are overdue (the named one among them when `state` is `overdue`). */
  overdue: number;
};

/**
 * The todo the strip names, from the group's open todos in `todoOrder`: the
 * first overdue one (mine first), else the first due today (mine first).
 * Null when nothing is overdue or due today. Every open todo counts, a step
 * of a tree included.
 */
export function todoStrip<T extends TodoRuleFields & HeldTodo>(
  todos: readonly T[],
  now: Date | number,
  timeZone: string,
  userId: string,
): TodoStrip<T> | null {
  const overdue: T[] = [];
  const today: T[] = [];
  for (const todo of todos) {
    const state = todoState(todo, now, timeZone);
    if (state === "overdue") overdue.push(todo);
    else if (state === "today") today.push(todo);
  }
  const pool = overdue.length ? overdue : today;
  const isMine = (t: T) => !!userId && holderIdOf(t) === userId;
  const todo = pool.find(isMine) ?? pool[0];
  if (!todo) return null;
  return {
    state: overdue.length ? "overdue" : "today",
    todo,
    mine: isMine(todo),
    more: overdue.length + today.length - 1,
    overdue: overdue.length,
  };
}

/**
 * The strip's words, in parts: the lead ("Overdue", "Today"), the todo's
 * title (the link) and the rest ("+2 more", or null). `text` is the whole
 * line: "Overdue: Call pharmacy · +2 more", "Today: Pick up walker".
 */
export function todoStripText(
  {
    state,
    todo: { title },
    more,
  }: {
    state: TodoStripState;
    todo: { title: string };
    more: number;
  },
  words: Words = activeWords(),
) {
  const t = words.of(todoText);
  return {
    lead: t(`strip.${state}.lead`),
    title,
    rest: more > 0 ? t("strip.more", { count: more }) : null,
    text:
      more > 0 ? t(`strip.${state}.lineMore`, { title, count: more }) : t(`strip.${state}.line`, { title }),
  };
}

/** The Todos list's chip the strip opens on: Mine when the named todo is mine, else Everyone (so it's there). */
export const todoStripWho = (strip: Pick<TodoStrip, "mine">) => (strip.mine ? "mine" : "everyone");
