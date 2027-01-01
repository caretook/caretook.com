import type { Words } from "@caretook/data/i18n";
import type { PrintMedicationInput, PrintRecipient } from "../medications/printSheet";

import {
  slotAmount,
  sortPasses,
  doseSlotsBetween,
  intervalText,
  chosenMedicationName,
  medicationTitle,
  namedLines,
  passLabel,
  scheduleHistory,
  toldApart,
} from "@caretook/data/schema";
import { clockText, dateTimeFormat, startOfDay, zonedInstant } from "@caretook/data/domain";
import { ENGLISH, labelWords, medicationPrint } from "@caretook/data/i18n";
import { doseStatus, medicationForm } from "@caretook/data/labels/medications";
import { byNameIn, collatorOf } from "../collator";
import { addDays, dayIn, isZone, printSheet } from "../medications/printSheet";
import type { ScheduleChange, ScheduleHistory, SchedulePass } from "@caretook/data/schema";

// The weekly bedside sheet's view model: one week in the recipient's zone, a
// row per pass and medication with a box per day, a line per expected dose
// for medications every few hours, then blank rows for as-needed medications and
// those whose schedule is unknown.
// Each day reads the schedule it had (`scheduleHistory`, from the group's
// change entries), so a change mid-week prints the old lines before it and
// the new ones from it on. Pure: no React or database here; web:unit tests it,
// and the print page renders it from the device's local copy (so it works
// offline). Imports are relative so web:unit can load it without Vite.

/** Blank rows each as-needed or unknown-schedule medication gets, with room for the time and initials. */
export const AS_NEEDED_LINES = 2;

/**
 * The marks in each dose box, one per answered dose state in the app: circle
 * or tick one. In their own boxes, in this order, so a photo of the sheet
 * reads back as the app's states. The sheet's legend says what each means.
 */
export const DOSE_MARKS = [
  { mark: "G", state: "given", label: doseStatus.given },
  { mark: "S", state: "skipped", label: doseStatus.skipped },
  { mark: "R", state: "refused", label: doseStatus.refused },
] as const;

/** The URL parameter for the week's first day ("YYYY-MM-DD"). */
export const WEEK_START_PARAM = "start";

/** One medication in one pass (or at one time of its own): a row of seven boxes. */
export type WeeklyRow = {
  /** Unique on the sheet: the group's key and the medication. */
  key: string;
  medicationId: string;
  /** "Lisinopril 10 mg", or the name alone where its ingredients would have to be listed ("Daytime Cold"). */
  title: string;
  form: string | null;
  /** What's given then: the slot's amount, else the usual dose; null when neither is set. */
  amount: string | null;
  /** Whether each of the sheet's days has this dose: false before a change adds it or after one drops it. */
  days: boolean[];
};

/** A pass, or a time of its own (a pass of one), with its medications by name. */
export type WeeklyGroup = {
  /** `pass:<id>` or `time:HH:MM`. */
  key: string;
  /** The pass's name; null for a time of its own. */
  name: string | null;
  /** "8:00", "21:00" (or "8:00 AM") by the words' clock. */
  time: string;
  rows: WeeklyRow[];
};

/**
 * A medication every few hours: a line per dose expected on the busiest day.
 * `lines[i][d]` is the `i`th dose on the sheet's `d`th day: its clock time
 * ("8:00", or "8:00 AM") from the due time; "" from when given (its time can't be known
 * ahead, so it's written in); null when that day expects fewer.
 */
export type WeeklyIntervalRow = {
  /** Unique on the sheet: the medication, and which of its rules the week had (a row per rule). */
  key: string;
  medicationId: string;
  title: string;
  form: string | null;
  amount: string | null;
  /** "Every 4 hours, from when given". */
  rule: string;
  lines: (string | null)[][];
};

/**
 * A row's name. One with several ingredients its name doesn't say goes by the short name dose rows use: paper can't
 * open a list, which the medication list has in full. With a single one its strength stays ("Tylenol (Acetaminophen
 * 500 mg)"): a dosing sheet says it where it can. With no strength to say, what tells it from another of its name follows.
 */
const rowTitle = (m: PrintMedicationInput & { apart?: string | null }) => {
  const [single, ...more] = namedLines(m.ingredients);
  if (!single || more.length) return chosenMedicationName(m);
  const title = medicationTitle(m);
  return !m.apart || single.strength || title.includes(m.apart) ? title : `${title} (${m.apart})`;
};

/** An as-needed medication: blank rows to write the time and initials in. */
const asNeededLimit = (maxPerDay: number | undefined, minMinutes: number | undefined, words: Words) => {
  const t = words.of(medicationPrint);
  const count = (minMinutes ?? 0) / 60;
  if (maxPerDay && minMinutes) return t("week.limit.maxGap", { max: maxPerDay, count });
  if (maxPerDay) return t("week.limit.max", { max: maxPerDay });
  if (minMinutes) return t("week.limit.gap", { count });
  return null;
};

export type WeeklyAsNeeded = {
  medicationId: string;
  title: string;
  form: string | null;
  amount: string | null;
  /** "Up to 4 in 24 hours", "At least 4 hours apart", both joined by a comma, or null without a limit. */
  limit: string | null;
  lines: number;
};

export type WeeklyDay = {
  /** "YYYY-MM-DD". */
  day: string;
  /** "Mon". */
  weekday: string;
  /** "Nov 16". */
  date: string;
};

export type WeeklySheet = {
  recipient: { name: string; dateOfBirth: string | null };
  groupName: string;
  /** The recipient's day when printed: "Nov 18, 2026". */
  printedOn: string;
  /** The week's first day, "YYYY-MM-DD". */
  start: string;
  /** "Nov 16 – 22, 2026", "Oct 26 – Nov 1, 2026", "Dec 28, 2026 – Jan 3, 2027". */
  label: string;
  days: WeeklyDay[];
  groups: WeeklyGroup[];
  /** The "Every few hours" group's medications, by name. */
  intervals: WeeklyIntervalRow[];
  asNeeded: WeeklyAsNeeded[];
  /** Medications whose schedule is unknown, with blank rows as an as-needed one; no limit. */
  unknown: WeeklyAsNeeded[];
  /** This week (its Monday in the recipient's zone). */
  thisWeekStart: string;
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day "YYYY-MM-DD", else null (an unknown or malformed `?start=`). */
export const parseWeekStart = (value: string | null | undefined): string | null => {
  if (!value || !DAY_RE.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
};

/** 0 for Monday … 6 for Sunday: a calendar day's weekday, the same in every zone. */
const mondayIndex = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/** The Monday of the week `now` is in, in `timeZone` (the device's when it's missing or unknown). */
export const thisWeekStart = (now: Date, timeZone: string | null | undefined) => {
  const today = dayIn(now, timeZone);
  return addDays(today, -mondayIndex(today));
};

/** The first day of the week `weeks` after `start`'s (negative is before). */
export const moveWeek = (start: string, weeks: number) => addDays(start, weeks * 7);

const utc = (day: string) => new Date(`${day}T00:00:00Z`);
const format = (day: string, options: Intl.DateTimeFormatOptions, locale?: string) =>
  dateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(utc(day));

/** "Nov 16 – 22, 2026", across a month "Oct 26 – Nov 1, 2026", across a year with both years. */
export const weekLabel = (start: string, givenLocale?: string, words: Words = ENGLISH) => {
  const locale = givenLocale ?? words.locale;
  const end = addDays(start, 6);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const sameMonth = sameYear && start.slice(5, 7) === end.slice(5, 7);
  const monthDay = (day: string) => format(day, { month: "short", day: "numeric" }, locale);
  const dayOnly = (day: string) => format(day, { day: "numeric" }, locale);
  const parts = {
    month: format(start, { month: "short" }, locale),
    startDay: dayOnly(start),
    endDay: dayOnly(end),
    startMonthDay: monthDay(start),
    endMonthDay: monthDay(end),
    startYear: start.slice(0, 4),
    endYear: end.slice(0, 4),
    year: end.slice(0, 4),
  };
  const t = words.of(medicationPrint);
  if (sameMonth) return t("week.range.sameMonth", parts);
  if (sameYear) return t("week.range.sameYear", parts);
  return t("week.range.otherYear", parts);
};

const blank = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The recipient's zone, else the device's. */
const zoneOf = (timeZone: string | null | undefined) =>
  isZone(timeZone) ? timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The sheet's first day: `weekStart` when it's a real day, else this week's Monday in `timeZone`. */
export const sheetStart = (
  weekStart: string | null | undefined,
  now: Date,
  timeZone: string | null | undefined,
) => parseWeekStart(weekStart ?? null) ?? thisWeekStart(now, timeZone);

/**
 * Where the change entries the sheet reads start: the day before its first
 * (dose matching reads the day either side), in `timeZone`.
 */
export const weekChangesFrom = (start: string, timeZone: string | null | undefined) =>
  startOfDay(addDays(start, -1), zoneOf(timeZone));

/** A medication as the sheet reads it: `createdAt` (ISO 8601) bounds its history. */
export type WeeklyMedicationInput = PrintMedicationInput & { createdAt?: string | null };

/**
 * The interval medications' rows (`WeeklyIntervalRow`) over `days`: a row per
 * interval rule each medication had that week, each day's lines from the rule
 * that held then.
 */
const intervalRows = (
  live: readonly WeeklyMedicationInput[],
  days: readonly WeeklyDay[],
  zone: string,
  histories: ReadonlyMap<string, ScheduleHistory>,
  passes: readonly SchedulePass[],
  changes: readonly ScheduleChange[],
  words: Words,
): WeeklyIntervalRow[] => {
  const first = days[0]?.day;
  const last = days.at(-1)?.day;
  if (!first || !last) return [];
  const from = startOfDay(first, zone);
  const to = startOfDay(addDays(last, 1), zone);
  const spansOf = new Map(
    live.map((m) => [m.id, histories.get(m.id)?.intervalsBetween(from.getTime(), to.getTime()) ?? []]),
  );
  const medications = live.filter((m) => spansOf.get(m.id)?.length);
  if (!medications.length) return [];
  // Every dose the week expects: with no doses and no `now`, nothing is answered or cut short.
  const slots = doseSlotsBetween({
    medications: medications.map((m) => ({ ...m, deletedAt: m.deletedAt ?? null })),
    passes,
    changes,
    doses: [],
    from,
    to,
    timeZone: zone,
  });
  const changedAt = changes.map((change) => Date.parse(change.occurredAt));
  const bounds = days.map((d) => ({
    from: startOfDay(d.day, zone).getTime(),
    to: startOfDay(addDays(d.day, 1), zone).getTime(),
  }));
  return medications.flatMap((m) =>
    (spansOf.get(m.id) ?? []).flatMap((span, k): WeeklyIntervalRow[] => {
      const rule = span.rule;
      const firstDay = dayIn(new Date(rule.startsAt), zone);
      const perDay = days.map((d, i): string[] => {
        const day = bounds[i]!;
        if (span.to <= day.from || span.from >= day.to) return [];
        // Lines only for a day with some moment it was taken, and no stop set back over it. Such a stretch
        // begins as the day or the span does, or at a change.
        const [start, end] = [Math.max(day.from, span.from), Math.min(day.to, span.to)];
        const history = histories.get(m.id);
        const isTaken = (ms: number) =>
          // A first dose set in the past opens the span before the change that set it.
          !history?.isStoppedAsOf(ms) && (history?.isTakenAt(ms) || (!!span.setAt && ms < span.setAt));
        if (![start, ...changedAt.filter((ms) => ms > start && ms < end)].some(isTaken)) return [];
        if (rule.from === "given")
          return d.day < firstDay
            ? []
            : Array.from({ length: Math.ceil(1440 / rule.everyMinutes) }, () => "");
        return slots
          .filter((s) => {
            const ms = Date.parse(s.at);
            return s.medication.id === m.id && s.day === d.day && ms >= span.from && ms < span.to;
          })
          .sort((a, b) => a.at.localeCompare(b.at))
          .map((s) => clockText(s.time, words));
      });
      const count = Math.max(0, ...perDay.map((times) => times.length));
      if (!count) return [];
      const dose = histories.get(m.id)?.doseAt(Math.max(span.from, from.getTime())) ?? m.dose;
      return [
        {
          key: k === 0 ? m.id : `${m.id}:${k}`,
          medicationId: m.id,
          title: rowTitle(m),
          form: m.form ? labelWords({ medicationForm }, m.form, words) : null,
          amount: slotAmount({ dose }, rule),
          rule: capitalized(intervalText(rule, words)),
          lines: Array.from({ length: count }, (_, i) => perDay.map((times) => times[i] ?? null)),
        },
      ];
    }),
  );
};

/**
 * The weekly sheet for a group's current medications:
 *
 * - seven days from `weekStart` (else this week's Monday in the recipient's
 *   zone): calendar days, so a clock change inside the week changes nothing;
 * - each day laid out by the schedule it had (`scheduleHistory` over
 *   `changes`): a dose a change adds or drops mid-week has boxes only on the
 *   days it was given; with no changes, every day reads the present schedule;
 * - a day a stop was set back over (typed later, then restarted) has none;
 * - a group per pass that has medications, in the passes' order, then one per
 *   time of its own, by time; in each, its medications by name, with the
 *   slot's amount (else the usual dose);
 * - each medication every few hours, by name: from the due time, each day's
 *   doses as the due-dose core lays them out (`doseSlotsBetween`, from the
 *   rule's first dose on), with their times; from when given, as many lines a
 *   day as the interval fits in 24 hours, from the first dose's day, the
 *   times left blank;
 * - each as-needed medication, by name, with `AS_NEEDED_LINES` blank rows;
 * - each medication of unknown schedule, likewise.
 *
 * Stopped and deleted medications are left out, and a slot in a pass this
 * device doesn't know. `words` is the language it's written in (English
 * unless given); `locale` is for tests, and beats the words' own.
 */
export const weeklySheet = ({
  recipient,
  groupName = "",
  medications,
  passes = [],
  changes = [],
  weekStart,
  now,
  locale: givenLocale,
  words = ENGLISH,
}: {
  recipient: PrintRecipient | null;
  groupName?: string;
  medications: readonly WeeklyMedicationInput[];
  /** The group's passes, deleted ones too (a schedule naming one keeps its name and time). */
  passes?: readonly SchedulePass[];
  /** The group's `medicationChange` entries from `weekChangesFrom` on, deleted ones too. */
  changes?: readonly ScheduleChange[];
  /** "YYYY-MM-DD"; null or unknown is this week. */
  weekStart?: string | null;
  now: Date;
  locale?: string;
  words?: Words;
}): WeeklySheet => {
  const locale = givenLocale ?? words.locale;
  // The header (name, date of birth, day printed) reads as the medication list's does.
  const header = printSheet({ recipient, groupName, medications: [], providers: [], now, locale, words });
  const current = sheetStart(weekStart, now, recipient?.timeZone);
  const zone = zoneOf(recipient?.timeZone);
  const thisWeek = thisWeekStart(now, recipient?.timeZone);

  const days: WeeklyDay[] = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(current, i);
    return {
      day,
      weekday: format(day, { weekday: "short" }, locale),
      date: format(day, { month: "short", day: "numeric" }, locale),
    };
  });

  const byName = byNameIn(collatorOf(words));
  const live = toldApart(
    medications.filter((m) => !m.deletedAt && m.status === "current").sort(byName),
    words,
  );
  const passOrder = new Map(sortPasses(passes).map((p, i) => [p.id, { pass: p, index: i }]));
  const histories = new Map(
    live.map((m) => [
      m.id,
      scheduleHistory({
        medication: {
          id: m.id,
          schedule: m.schedule,
          status: m.status,
          dose: m.dose,
          createdAt: m.createdAt ?? null,
          startedOn: m.startedOn,
          stoppedOn: m.stoppedOn,
        },
        passes,
        changes,
        timeZone: zone,
      }),
    ]),
  );

  const groups = new Map<string, WeeklyGroup & { order: [number, string] }>();
  for (const m of live) {
    const history = histories.get(m.id);
    if (!history) continue;
    for (const [i, d] of days.entries()) {
      for (const slot of history.slotsOn(d.day)) {
        const slotMs = zonedInstant(d.day, slot.time, zone).getTime();
        // Restarted since, but stopped as of then.
        if (history.isStoppedAsOf(slotMs)) continue;
        const known = slot.passId ? passOrder.get(slot.passId) : undefined;
        const key = known ? `pass:${known.pass.id}` : `time:${slot.time}`;
        let group = groups.get(key);
        if (!group) {
          group = {
            key,
            name: known ? passLabel(known.pass, words) : null,
            time: clockText(known ? known.pass.time : slot.time, words),
            rows: [],
            // Passes first in their order, then times of their own by time.
            order: known ? [known.index, ""] : [Number.MAX_SAFE_INTEGER, slot.time],
          };
          groups.set(key, group);
        }
        // The usual dose as it was at the slot's moment; a different amount is a row of its own.
        const dose = history.doseAt(slotMs);
        const amount = slotAmount({ dose }, slot);
        const mine = group.rows.filter((r) => r.medicationId === m.id);
        let row = mine.find((r) => r.amount === amount);
        if (!row) {
          row = {
            key: mine.length ? `${key}:${m.id}:${mine.length}` : `${key}:${m.id}`,
            medicationId: m.id,
            title: rowTitle(m),
            form: m.form ? labelWords({ medicationForm }, m.form, words) : null,
            amount,
            days: days.map(() => false),
          };
          group.rows.push(row);
        }
        row.days[i] = true;
      }
    }
  }

  const rank = new Map(live.map((m, i) => [m.id, i]));
  const intervals = intervalRows(live, days, zone, histories, passes, changes, words);

  const blankRows = (m: WeeklyMedicationInput, limit: string | null): WeeklyAsNeeded => ({
    medicationId: m.id,
    title: rowTitle(m),
    form: m.form ? labelWords({ medicationForm }, m.form, words) : null,
    amount: blank(m.dose),
    limit,
    lines: AS_NEEDED_LINES,
  });
  const asNeeded = live.flatMap((m) =>
    m.schedule.type === "asNeeded"
      ? [blankRows(m, asNeededLimit(m.schedule.maxPerDay, m.schedule.minMinutes, words))]
      : [],
  );
  const unknown = live.filter((m) => m.schedule.type === "unknown").map((m) => blankRows(m, null));

  return {
    recipient: header.recipient,
    groupName: header.groupName,
    printedOn: header.printedOn,
    start: current,
    label: weekLabel(current, locale, words),
    days,
    groups: [...groups.values()]
      .sort((a, b) => a.order[0] - b.order[0] || a.order[1].localeCompare(b.order[1]))
      // Each medication by name; one with two amounts in a group has its rows together.
      .map(({ order: _order, ...group }) => ({
        ...group,
        rows: group.rows.sort((a, b) => (rank.get(a.medicationId) ?? 0) - (rank.get(b.medicationId) ?? 0)),
      })),
    intervals,
    asNeeded,
    unknown,
    thisWeekStart: thisWeek,
  };
};
