import type { TodoRuleFields, TodoState } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";

import {
  assigneeLabel,
  clockText,
  daysLate,
  dueText,
  localDate,
  shortDay,
  todoState,
} from "@caretook/data/domain";
import { todoPages } from "@caretook/data/i18n";
import { activeWords } from "~/lib/i18n/useWords";

// How the todo page words a todo (pure; web:unit tests it): the header's
// badge, the assignee, the due day and the done-by line. Days and times are
// wall-clock in the recipient's zone, like the list's (`domain/todos/todoDisplay.ts` in `@caretook/data`).
// Each takes the words last and writes in the language in use unless given others.

/** The header's badge: "Done" or "Overdue", else none. */
export const todoBadge = (
  state: TodoState,
  words: Words = activeWords(),
): { label: string; tone: "done" | "overdue" } | null => {
  const t = words.of(todoPages);
  if (state === "done") return { label: t("page.badge.done"), tone: "done" };
  if (state === "overdue") return { label: t("page.badge.overdue"), tone: "overdue" };
  return null;
};

/** Who it's for: a member ("you" for me), "Aunt May (not in the group)", or "Unassigned (anyone)". */
export const assigneeText = (
  todo: Pick<TodoRuleFields, "assigneeId" | "assigneeName">,
  nameOf: (userId: string) => string,
  words: Words = activeWords(),
) => {
  const t = words.of(todoPages);
  const who = assigneeLabel(todo, nameOf, words);
  if (who.type === "name") return t("assignee.outside", { name: who.label });
  if (who.type === "none") return t("assignee.nobody");
  return who.label;
};

const UTC = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d));
};

const dayFormats = new Map<string, Intl.DateTimeFormat>();
/** A day in the words' locale, in full ("Friday, Nov 21"), with the year when asked. */
const longDay = (date: string, words: Words, year: boolean) => {
  const locale = words.locale ?? "en-US";
  const key = `${locale}|${year}`;
  let format = dayFormats.get(key);
  if (!format)
    dayFormats.set(
      key,
      (format = new Intl.DateTimeFormat(locale, {
        weekday: "long",
        month: "short",
        day: "numeric",
        ...(year && { year: "numeric" }),
        timeZone: "UTC",
      })),
    );
  return format.format(UTC(date));
};

const clockFormats = new Map<string, Intl.DateTimeFormat>();
/** A time of day in the words' locale ("2:05 PM", "14:05") in `timeZone`. */
const clock = (iso: string, timeZone: string, words: Words) => {
  const locale = words.locale ?? "en-US";
  const key = `${locale}|${timeZone}`;
  let format = clockFormats.get(key);
  if (!format)
    clockFormats.set(
      key,
      (format = new Intl.DateTimeFormat(locale, {
        hour: "numeric",
        minute: "2-digit",
        timeZone,
      })),
    );
  return format.format(new Date(iso));
};

/**
 * The due row: the day in full ("Friday, Nov 21 at 17:00", with the year
 * when it isn't this year's) and, while open, the list's due line ("Due
 * tomorrow 17:00"). The header's badge says Overdue, so an overdue one says
 * only how late it is, from a day on ("2 days late"). Undated: "No due date"
 * alone.
 */
export const dueLines = (
  todo: Pick<TodoRuleFields, "dueOn" | "dueTime" | "doneAt">,
  now: Date | number,
  timeZone: string,
  words: Words = activeWords(),
): { day: string; status: string | null } => {
  const t = words.of(todoPages);
  if (!todo.dueOn) return { day: t("page.due.none"), status: null };
  const thisYear = localDate(now, timeZone).slice(0, 4) === todo.dueOn.slice(0, 4);
  const day = longDay(todo.dueOn, words, !thisYear);
  const status = () => {
    if (todoState(todo, now, timeZone) !== "overdue") return dueText(todo, now, timeZone, words);
    const late = daysLate(todo, now, timeZone);
    return late > 0 ? t("page.due.late", { count: late }) : null;
  };
  return {
    day: todo.dueTime ? t("page.due.at", { day, time: clockText(todo.dueTime, words) }) : day,
    status: status(),
  };
};

/** "Done by Sam Okafor · today at 14:05", "Done by you · Tue at 09:30". None while open. */
export const doneByLine = (
  todo: Pick<TodoRuleFields, "doneAt"> & { doneBy: string | null },
  nameOf: (userId: string) => string,
  now: Date | number,
  timeZone: string,
  me?: string,
  words: Words = activeWords(),
): string | null => {
  if (!todo.doneAt) return null;
  const t = words.of(todoPages);
  const when = {
    day: shortDay(localDate(todo.doneAt, timeZone), localDate(now, timeZone), words),
    time: clock(todo.doneAt, timeZone, words),
  };
  if (todo.doneBy && todo.doneBy === me) return t("page.doneByMe", when);
  return t("page.doneBy", { name: todo.doneBy ? nameOf(todo.doneBy) : t("page.someone"), ...when });
};
