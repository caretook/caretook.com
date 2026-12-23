import type { Words } from "@caretook/data/i18n";
import type { TodoTree, TreeTodo } from "./todoTreeView";

import { todos as todoText } from "@caretook/data/i18n";
import type { TodoRuleFields } from "@caretook/data/domain";
import { isUnassigned, localDate, todoState, dayHeading } from "@caretook/data/domain";
import { activeWords } from "~/lib/i18n/useWords";

// The todo list's shape (pure; web:unit tests it): which todos the
// Everyone / Mine / Unassigned filter shows, its default, and the sections
// of trees (Overdue, Today, a day per later day, No due date) in list order.

/** The "Assigned to" filter's choices, in menu order (Everyone first: the default). */
export const TODO_WHO = ["everyone", "mine", "unassigned"] as const;
export type TodoWho = (typeof TODO_WHO)[number];

/** The filter's URL param. */
export const WHO_PARAM = "who";

/** `?who=` from a search string, or null (none, or unknown). */
export const parseWho = (search: string): TodoWho | null => {
  const value = new URLSearchParams(search).get(WHO_PARAM);
  return (TODO_WHO as readonly (string | null)[]).includes(value) ? (value as TodoWho) : null;
};

/** The list's quick text filter's URL param (the search box; never a filter in the menu). */
export const TODO_QUERY_PARAM = "q";

/** `?q=` from a search string, trimmed ("" for none). */
export const todoQueryOf = (search: string) =>
  (new URLSearchParams(search).get(TODO_QUERY_PARAM) ?? "").trim();

/** `search` with `q` as its text (trimmed; empty drops `?q=`), the rest kept. */
export const setTodoQuery = (search: string, q: string) => {
  const params = new URLSearchParams(search);
  if (q.trim()) params.set(TODO_QUERY_PARAM, q.trim());
  else params.delete(TODO_QUERY_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
};

/** What an empty open list says, naming the filter, the tag and the text on. */
export const emptyTodosText = (
  who: TodoWho,
  q = "",
  tagName?: string | null,
  words: Words = activeWords(),
) => {
  const t = words.of(todoText);
  const text = q.trim();
  if (tagName && text) return t(`empty.${who}.tagText`, { tag: tagName, text });
  if (tagName) return t(`empty.${who}.tag`, { tag: tagName });
  return text ? t(`empty.${who}.text`, { text }) : t(`empty.${who}.plain`);
};

/** What an empty Done-only list says: none done yet, or none the filters or the search keep. */
export const emptyDoneText = (narrowed: boolean, words: Words = activeWords()) =>
  words.of(todoText)(narrowed ? "empty.done.narrowed" : "empty.done.plain");

/** The filter with no `?who=`: Everyone, always (Mine and Unassigned narrow it). */
export const DEFAULT_WHO: TodoWho = "everyone";

/** The filter in effect: `?who=`, else Everyone. */
export const whoOf = (search: string): TodoWho => parseWho(search) ?? DEFAULT_WHO;

/** `contact`: the live saved person it names; null once deleted, when nobody has it. */
type Assigned = Pick<TodoRuleFields, "assigneeId" | "assigneeName" | "contactId" | "doneAt"> & {
  contact: object | null;
};

/**
 * Whether the filter shows a todo. Mine: assigned to me. Unassigned: nobody
 * (a saved person's or typed-in name's todo isn't up for grabs, so it's under Everyone only).
 */
export function showsTodo(who: "mine", todo: Pick<Assigned, "assigneeId">, userId: string): boolean;
export function showsTodo(who: TodoWho, todo: Assigned, userId: string): boolean;
export function showsTodo(
  who: TodoWho,
  todo: Pick<Assigned, "assigneeId"> & Partial<Assigned>,
  userId: string,
) {
  if (who === "everyone") return true;
  if (who === "mine") return todo.assigneeId === userId;
  // Only "mine" takes a todo without the rest.
  return isUnassigned(todo as Assigned, () => !!todo.contact);
}

export type TodoSection<T> = {
  /** "overdue", "today", "YYYY-MM-DD" (a later day) or "undated". */
  key: string;
  label: string;
  trees: TodoTree<T>[];
};

/**
 * Open trees (`todoTrees`, in list order) in sections, each under its lead's
 * (its most urgent open shown todo's) Overdue, Today, day or No due date;
 * empty sections are left out, and so is a tree with nothing open shown. A
 * subtask never sections alone: it's in its tree.
 */
export const todoSections = <T extends TreeTodo>(
  trees: readonly TodoTree<T>[],
  now: Date | number,
  timeZone: string,
  words: Words = activeWords(),
): TodoSection<T>[] => {
  const today = localDate(now, timeZone);
  const sections: TodoSection<T>[] = [];
  for (const tree of trees) {
    if (!tree.lead) continue;
    const state = todoState(tree.lead, now, timeZone);
    const key = state === "upcoming" ? tree.lead.dueOn! : state;
    let section = sections.at(-1);
    if (section?.key !== key) {
      const label =
        state === "overdue" || state === "today" || state === "undated"
          ? words.of(todoText)(`section.${state}`)
          : dayHeading(key, today, words);
      section = { key, label, trees: [] };
      sections.push(section);
    }
    section.trees.push(tree);
  }
  return sections;
};
