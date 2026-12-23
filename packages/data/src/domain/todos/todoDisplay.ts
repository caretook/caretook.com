import type { AssigneeFields, TodoRuleFields } from "./todoRules";

import { planText } from "../../i18n/en/planText";
import { shellText } from "../../i18n/en/shellText";
import { ENGLISH, listWords, type Words } from "../../i18n/words";
import { parseRule } from "../appointments/repeatRule";
import { repeatEnd, repeatPart } from "../appointments/repeatText";
import { clockText } from "../core/clockText";
import { localDate } from "../core/entryTiming";
import { DAY_MS } from "../core/time";
import { assigneeOf, todoState } from "./todoRules";

// How todos are worded (pure; web:unit tests it; the one home for it): the
// due line, the done line, the assignee chip and a link's label. Due days
// and times are wall-clock in the recipient's zone, and so is "today". Times
// follow the words' clock (AM and PM or 24-hour), like medication slots.

/** Whole calendar days from `a` to `b` ("YYYY-MM-DD"). */
const daysBetween = (a: string, b: string) => {
  const day = (d: string) => {
    const [y, m, dd] = d.split("-").map(Number);
    return Date.UTC(y!, m! - 1, dd);
  };
  return Math.round((day(b) - day(a)) / DAY_MS);
};

const asUtc = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d));
};

const DAY_FORMATS = {
  weekday: { weekday: "short" },
  monthDay: { month: "short", day: "numeric" },
  monthDayYear: { month: "short", day: "numeric", year: "numeric" },
  long: { weekday: "long", month: "short", day: "numeric" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

const formats = new Map<string, Intl.DateTimeFormat>();
/** A day in the words' locale (American English where none is given). */
const formatUtc = (name: keyof typeof DAY_FORMATS, date: string, words: Words) => {
  const locale = words.locale ?? "en-US";
  const key = `${locale}|${name}`;
  let format = formats.get(key);
  if (!format)
    formats.set(key, (format = new Intl.DateTimeFormat(locale, { ...DAY_FORMATS[name], timeZone: "UTC" })));
  return format.format(asUtc(date));
};

/** A day near `today`: "today", "tomorrow", "yesterday", a weekday within the week ahead or behind, else "Nov 28" (with the year when it isn't this year's). */
export const shortDay = (date: string, today: string, words: Words = ENGLISH): string => {
  const t = words.of(planText);
  const diff = daysBetween(today, date);
  if (diff === 0) return t("day.today");
  if (diff === 1) return t("day.tomorrow");
  if (diff === -1) return t("day.yesterday");
  if (Math.abs(diff) < 7) return formatUtc("weekday", date, words);
  return formatUtc(date.slice(0, 4) === today.slice(0, 4) ? "monthDay" : "monthDayYear", date, words);
};

/** A section heading for a later day: "Tomorrow", then "Friday, Nov 21". */
export const dayHeading = (date: string, today: string, words: Words = ENGLISH): string =>
  daysBetween(today, date) === 1 ? words.of(planText)("day.heading") : formatUtc("long", date, words);

/** A todo's stored time as it reads: as stored with no locale ("07:00", what connected AI apps read), else by the clock. */
const dueClock = (time: string, words: Words) => (words.locale === undefined ? time : clockText(time, words));

/** Whole days since its due day: 0 on the day itself, and for one with no due day. */
export const daysLate = (todo: Pick<TodoRuleFields, "dueOn">, now: Date | number, timeZone: string) =>
  todo.dueOn ? Math.max(0, daysBetween(todo.dueOn, localDate(now, timeZone))) : 0;

/**
 * The due line: "Due today", "Due today 17:00", "Due tomorrow", "Due Fri
 * 14:00", "Due Nov 28", "Overdue · 2 days", "Overdue · since 09:00", "No
 * due date". A done todo has none (see `doneText`).
 */
export const dueText = (
  todo: Pick<TodoRuleFields, "dueOn" | "dueTime" | "doneAt">,
  now: Date | number,
  timeZone: string,
  words: Words = ENGLISH,
): string | null => {
  const t = words.of(planText);
  const state = todoState(todo, now, timeZone);
  if (state === "done") return null;
  if (state === "undated" || !todo.dueOn) return t("todo.noDue");
  const today = localDate(now, timeZone);
  if (state === "overdue") {
    const late = daysLate(todo, now, timeZone);
    return late > 0
      ? t("todo.late", { count: late })
      : t("todo.lateSince", { time: dueClock(todo.dueTime ?? "", words) });
  }
  const day = shortDay(todo.dueOn, today, words);
  return todo.dueTime
    ? t("todo.dueAt", { day, time: dueClock(todo.dueTime, words) })
    : t("todo.due", { day });
};

/** "Done by Sam · Tue", "Done by you · today" (its own phrase when `me`, the viewer's id, did it). */
export const doneText = (
  todo: Pick<TodoRuleFields, "doneAt"> & { doneBy: string | null },
  nameOf: (userId: string) => string,
  now: Date | number,
  timeZone: string,
  me?: string,
  words: Words = ENGLISH,
): string | null => {
  const t = words.of(planText);
  if (!todo.doneAt) return null;
  const day = shortDay(localDate(todo.doneAt, timeZone), localDate(now, timeZone), words);
  if (todo.doneBy && todo.doneBy === me) return t("todo.doneByMe", { day });
  return t("todo.done", { name: todo.doneBy ? nameOf(todo.doneBy) : t("todo.someone"), day });
};

export type AssigneeLabel =
  | { type: "member"; userId: string; label: string }
  /** `kind`: their provider type; null once they're deleted. */
  | { type: "contact"; contactId: string; kind: string | null; label: string }
  | { type: "name"; label: string }
  | { type: "none"; label: string };

/**
 * The assignee chip: a member's name ("you" for me), a saved person's
 * (`contact`, "Removed provider" once deleted), a typed-in name (shown
 * with a person-outline icon and no link), or "Unassigned".
 */
export const assigneeLabel = (
  todo: AssigneeFields & { contact: { name: string; type: string; memberId: string | null } | null },
  nameOf: (userId: string) => string,
  words: Words = ENGLISH,
): AssigneeLabel => {
  const who = assigneeOf(todo);
  if (who.type === "member") return { type: "member", userId: who.userId, label: nameOf(who.userId) };
  if (who.type === "contact") {
    const { contact } = todo;
    const label = contact?.name ?? words.of(shellText)("removedProvider");
    return { type: "contact", contactId: who.contactId, kind: contact?.type ?? null, label };
  }
  if (who.type === "name") return { type: "name", label: who.name };
  return { type: "none", label: words.of(planText)("todo.unassigned") };
};

/** A linked provider's or medication's label, greyed "(removed)" when it was deleted. */
export const linkLabel = (name: string, deleted: boolean, words: Words = ENGLISH): string =>
  deleted ? words.of(planText)("todo.removed", { name }) : name;

/** The polite status after a tick: "Done: Call the pharmacy". */
export const completedText = (title: string, words: Words = ENGLISH): string =>
  words.of(planText)("todo.completed", { title });

// How a repeating todo words its repeat, on its page and on
// quick entry's card: "Repeats weekly on Monday". The due day
// and time have their own row, so neither is here. The connector's `repeats` is `todoRepeatText` (the series wording).

/**
 * A repeating todo's repeat in words: "Repeats weekly on Monday", "Repeats
 * every 2 weeks on Monday and Thursday", "Repeats monthly on the last
 * Friday · until Jan 31", "Repeats daily · 10 times". Null when it doesn't
 * repeat; "Repeats" for a rule it can't read.
 */
export const todoRepeatLine = (
  todo: { repeatRule: string | null; repeatStartsOn?: string | null },
  words: Words = ENGLISH,
): string | null => {
  if (!todo.repeatRule) return null;
  const t = words.of(planText);
  const parsed = parseRule(todo.repeatRule);
  if (!parsed.ok) return t("repeat.unreadable");
  const { rule } = parsed;
  const { key, names, ...values } = repeatPart(rule, "long", words);
  const line = t(`line.${key}`, {
    day: "",
    week: "",
    weekday: "",
    ...values,
    days: listWords(names, words),
    count: rule.interval,
  });
  const until = (day: string) =>
    formatUtc(todo.repeatStartsOn?.slice(0, 4) === day.slice(0, 4) ? "monthDay" : "monthDayYear", day, words);
  return repeatEnd(rule, line, until, "note", words);
};
