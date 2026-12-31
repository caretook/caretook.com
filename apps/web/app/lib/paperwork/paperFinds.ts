import type { PaperFindField, ScanRow } from "@caretook/data/domain";
import type { CarePeriodContentInput } from "@caretook/data/schema";
import type { ContactHere } from "../providers/scannedContacts";
import type { CheckField, CheckValues } from "./paperKinds";

import { bareContactName, zonedInstant } from "@caretook/data/domain";
import { foldName } from "../providers/providerImport";
import { contactHere } from "../providers/scannedContacts";
import { partOf } from "./paperKinds";

// A paper's stay, visits, things to book and conditions, against what the group has: which are here already, how each
// row opens, and what a save of the ticked ones writes. Pure; `paperFinds.sync.ts` reads the group and writes.

/** What the group has that such a row may already be. */
export type PaperGroup = {
  /** Its care periods, oldest first, each ending where the next starts (ISO 8601; null: still on). */
  periods: readonly {
    id: string;
    type: string;
    label: string | null;
    placeProviderId: string | null;
    placeDetail: string | null;
    startsAt: string;
    endsAt: string | null;
  }[];
  /** Its events on the days the paper prints, none that was cancelled. `day`: in the care recipient's zone. */
  events: readonly { id: string; title: string; day: string; people: readonly string[] }[];
  /** Its to-dos not done yet. */
  todos: readonly { id: string; title: string }[];
  /** The conditions somebody has now. */
  conditions: readonly { id: string; name: string }[];
};

export const EMPTY_GROUP: PaperGroup = { periods: [], events: [], todos: [], conditions: [] };

export type FindClock = { timeZone: string; now: Date };

const dayOf = (moment: string) => moment.slice(0, 10);
const timeOf = (moment: string) => (moment.includes("T") ? moment.slice(11, 16) : null);
/** A printed moment, or its day's start where it has no time, on the paper's clock. */
const instantOf = (moment: string, timeZone: string) =>
  zonedInstant(dayOf(moment), timeOf(moment) ?? "00:00", timeZone);
const dayAfter = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
const todayIn = ({ timeZone, now }: FindClock) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    now,
  );

/** Where somebody was when a hospital's stay was over: at neither of these. */
const IN_CARE: readonly string[] = ["hospital", "emergency"];

/** The names a condition goes by: whole and before its brackets (`names`), and what stands in them (`inside`). */
const conditionNames = (name: string) => {
  const [, before, inside] = /^(.*?)\s*\(([^)]+)\)/.exec(name) ?? [];
  const folded = (all: readonly (string | undefined)[]) =>
    all.map((one) => foldName(one ?? "")).filter((one) => one.length > 2);
  return { names: folded([name, before]), inside: folded([inside]) };
};
/** Brackets may hold another name for it, or where it is: the same ones on two names ("(left leg)") say nothing. */
const isSameCondition = (one: string, other: string) => {
  const [a, b] = [conditionNames(one), conditionNames(other)];
  return (
    [...a.names, ...a.inside].some((each) => b.names.includes(each)) ||
    b.inside.some((each) => a.names.includes(each))
  );
};

/** What two rows of one thing share; empty where a row says too little to tell. */
export const findKey = (values: CheckValues) => {
  const name = foldName(values.name ?? "");
  const part = partOf(values);
  if (part === "stay") return `stay ${values.name} ${dayOf(values.from ?? "")}`;
  if (part === "visit") return `visit ${values.when} ${bareContactName(values.who ?? "") || name}`;
  return name && `${part} ${name}`;
};

/** What the group has that the row is already, by its id. */
export function findHere(values: CheckValues, group: PaperGroup, timeZone: string): string | null {
  const part = partOf(values);
  const name = foldName(values.name ?? "");
  if (part === "stay") {
    if (!values.from) return null;
    const from = instantOf(values.from, timeZone).getTime();
    const to = instantOf(values.to || dayAfter(dayOf(values.from)), timeZone).getTime();
    return (
      group.periods.find(
        (one) =>
          one.type === values.name &&
          Date.parse(one.startsAt) < Math.max(to, from + 1) &&
          (one.endsAt === null || Date.parse(one.endsAt) > from),
      )?.id ?? null
    );
  }
  if (part === "visit") {
    if (!values.when) return null;
    const who = bareContactName(values.who ?? "");
    return (
      group.events.find(
        ({ day, title, people }) =>
          day === dayOf(values.when!) &&
          ((!!name && foldName(title) === name) ||
            (!!who && [title, ...people].some((one) => bareContactName(one) === who))),
      )?.id ?? null
    );
  }
  if (part === "todo") return group.todos.find(({ title }) => foldName(title) === name)?.id ?? null;
  if (part !== "condition") return null;
  return group.conditions.find((one) => isSameCondition(one.name, values.name ?? ""))?.id ?? null;
}

/** Whether a stay ends on the day it began and at no hour after it did: none is printed, or one is misread. */
const endsAsItBegan = ({ from, to }: CheckValues, timeZone: string) =>
  !!from && !!to && dayOf(from) === dayOf(to) && instantOf(to, timeZone) <= instantOf(from, timeZone);

/** Whether a period of the group's starts after the stay does and by its last day: what came next is on record. */
const goesOn = ({ from, to }: CheckValues, { periods }: PaperGroup, timeZone: string) => {
  if (!from || !to) return false;
  const [start, end] = [instantOf(from, timeZone), zonedInstant(dayAfter(dayOf(to)), "00:00", timeZone)];
  return periods.some(({ startsAt }) => {
    const at = Date.parse(startsAt);
    return at > start.getTime() && at < end.getTime();
  });
};

/**
 * The rows as the check opens with them, the visits by day and before what is to be booked. A visit already past asks
 * nothing and is left out; a stay still to come, or in the middle of which the group has another period starting, waits
 * for a look.
 */
export function findRows(
  finds: readonly ScanRow<PaperFindField>[],
  group: PaperGroup,
  clock: FindClock,
): ScanRow<CheckField>[] {
  const today = todayIn(clock);
  const rank = ({ reading: { values } }: ScanRow<PaperFindField>) =>
    values.part === "visit" ? `1${values.when}` : values.part === "todo" ? "2" : "0";
  return [...finds]
    .sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0))
    .map((row): ScanRow<CheckField> => {
      const { values } = row.reading;
      const { byField: _, ...rest } = row;
      if (values.part === "visit" && values.when && dayOf(values.when) < today)
        return { ...rest, reading: { ...row.reading, unsure: [] }, doubt: "past" };
      if (values.part !== "stay" || !values.from) return row;
      const inside = values.to
        ? group.periods.some(
            ({ startsAt }) =>
              Date.parse(startsAt) > instantOf(values.from!, clock.timeZone).getTime() &&
              Date.parse(startsAt) < instantOf(values.to!, clock.timeZone).getTime(),
          )
        : false;
      if (inside || instantOf(values.from, clock.timeZone) > clock.now) return { ...rest, doubt: "unsure" };
      // One day for both and no hour they left at: when is asked.
      const asks = endsAsItBegan(values, clock.timeZone) && (!row.doubt || row.byField);
      const unsure = [...new Set([...row.reading.unsure, "to" as const])];
      return asks ? { ...row, reading: { ...row.reading, unsure }, doubt: "unsure", byField: true } : row;
    });
}

/** What a save writes of these rows, in its order: periods and conditions, then each visit, then what is to be booked. */
export type PaperFindsPlan = {
  /** A row's stay, then where they went after it, where the group has nothing on record. */
  periods: readonly { row: number; content: CarePeriodContentInput }[];
  conditions: readonly { row: number; name: string }[];
  /** `people`: the contacts it is with, the group's own or ones this save adds. */
  visits: readonly {
    row: number;
    id: string;
    content: { title: string; occurredAt: string; timeZone: string; allDay: boolean; place: string | null };
    people: readonly string[];
  }[];
  todos: readonly { row: number; id: string; title: string }[];
};
export const NO_FINDS: PaperFindsPlan = { periods: [], conditions: [], visits: [], todos: [] };

/** A ticked row: its place among the paper's rows and its values. */
export type FindTicked = { key: number; values: CheckValues };

type Period = Pick<CarePeriodContentInput, "type" | "label" | "placeProviderId" | "placeDetail">;

/** Where somebody was before a stay, and so is again after it: the latest that is no hospital, else home. */
const beforeStay = (from: Date, { periods }: PaperGroup): Period => {
  const was = periods
    .filter(({ type, startsAt }) => !IN_CARE.includes(type) && Date.parse(startsAt) <= from.getTime())
    .at(-1);
  return {
    type: (was?.type ?? "home") as Period["type"],
    label: was?.label ?? null,
    placeProviderId: was?.placeProviderId ?? null,
    placeDetail: was?.placeDetail ?? null,
  };
};

/**
 * The care periods a stay's row makes: the stay, and where they went back to at its end. No second one where the paper
 * prints no end, the end is still to come, or the group has what came next. An end later today is that day, no hour. One
 * on the day it began with no hour after it did is the day after, or this moment while that day lasts: the paper says it
 * is over.
 */
export function stayPeriods(
  values: CheckValues,
  group: PaperGroup,
  contacts: readonly ContactHere[],
  clock: FindClock,
): CarePeriodContentInput[] {
  const { from, to, where } = values;
  if (!from) return [];
  const { timeZone, now } = clock;
  const starts = instantOf(from, timeZone);
  const place = where
    ? contacts.find((one) => !one.deletedAt && foldName(one.name) === foldName(where))
    : undefined;
  const stay: CarePeriodContentInput = {
    type: values.name === "emergency" ? "emergency" : "hospital",
    label: null,
    placeProviderId: place?.id ?? null,
    placeDetail: place ? null : where || null,
    startedAt: starts.toISOString(),
    dateOnly: !timeOf(from),
  };
  if (!to || goesOn(values, group, timeZone)) return [stay];
  const sameDay = endsAsItBegan(values, timeZone);
  const dayEnds = zonedInstant(sameDay ? dayAfter(dayOf(to)) : dayOf(to), "00:00", timeZone);
  const stillToday = sameDay && dayEnds > now;
  const hour = stillToday || (!sameDay && !!timeOf(to) && instantOf(to, timeZone) <= now);
  const ends = stillToday ? now : hour ? instantOf(to, timeZone) : dayEnds;
  if (ends > now || ends <= starts) return [stay];
  const back = beforeStay(starts, group);
  const live = contacts.some(({ id, deletedAt }) => id === back.placeProviderId && !deletedAt);
  return [
    stay,
    {
      ...back,
      placeProviderId: live ? back.placeProviderId : null,
      startedAt: ends.toISOString(),
      dateOnly: !hour,
    },
  ];
}

/**
 * The plan of the ticked rows. One the group has is written no second time: a visit or a to-do is linked to the paper
 * (`events`, `todoLinks`), a stay or a condition is left as it stands. `contacts`: the group's own and those the same
 * save adds, for a visit's person and a stay's hospital.
 */
export function planFinds(
  ticked: readonly FindTicked[],
  { group, contacts, clock }: { group: PaperGroup; contacts: readonly ContactHere[]; clock: FindClock },
  newId: () => string = () => crypto.randomUUID(),
): { finds: PaperFindsPlan; events: string[]; todoLinks: string[] } {
  const { timeZone } = clock;
  const periods: PaperFindsPlan["periods"][number][] = [];
  const conditions: PaperFindsPlan["conditions"][number][] = [];
  const visits: PaperFindsPlan["visits"][number][] = [];
  const todos: PaperFindsPlan["todos"][number][] = [];
  const events: string[] = [];
  const todoLinks: string[] = [];
  for (const { key: row, values } of ticked) {
    const part = partOf(values);
    const here = findHere(values, group, timeZone);
    const name = values.name?.trim() ?? "";
    if (part === "stay" && !here)
      periods.push(...stayPeriods(values, group, contacts, clock).map((content) => ({ row, content })));
    if (part === "condition" && !here) conditions.push({ row, name });
    if (part === "visit" && values.when) {
      const id = here ?? newId();
      events.push(id);
      if (here) continue;
      const who = values.who && contactHere({ name: values.who }, contacts);
      visits.push({
        row,
        id,
        content: {
          title: name,
          occurredAt: instantOf(values.when, timeZone).toISOString(),
          timeZone,
          allDay: !timeOf(values.when),
          place: values.where?.trim() || null,
        },
        people: who ? [who.id] : [],
      });
    }
    if (part === "todo") {
      const id = here ?? newId();
      todoLinks.push(id);
      if (!here) todos.push({ row, id, title: name });
    }
  }
  return { finds: { periods, conditions, visits, todos }, events, todoLinks };
}
