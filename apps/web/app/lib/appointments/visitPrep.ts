import type {
  MedicationSchedule,
  MedicationStatus,
  ScheduleChange,
  TimelineEntryDetails,
  UnitChoices,
  VitalFieldSpec,
  VitalReading,
  VitalType,
} from "@caretook/data/schema";
import type { Words } from "@caretook/data/i18n";
import type { DatedLabResult } from "../timeline/labHistory.sync";
import type { VisitWindow } from "./visitWindow";

import {
  fieldUnitLabel,
  isCarePeriodType,
  isKnownReading,
  isMedicationChangeDetails,
  isPassMovedDetails,
  isSymptomDetails,
  isVitalDetails,
  labFlag,
  labReading,
  labResultLine,
  labSavedAs,
  symptomKey,
  toDisplay,
  VITAL_TYPES,
  VITALS,
  withUnit,
  doseSlotsBetween,
  missedDoseCounts,
  changeText,
  medicationTitle,
  passMovedText,
  scheduleText,
} from "@caretook/data/schema";
import { addDays, dateTimeFormatOf, localDate, startOfDay, zonedInstant } from "@caretook/data/domain";
import { ENGLISH, labelWords, localeOf, visitText } from "@caretook/data/i18n";
import { periodTypeShort } from "@caretook/data/labels/carePeriods";
import { vital } from "@caretook/data/labels/vitals";
import { isSameName, latestLabResults } from "../timeline/latestLabResults";
import type { NoteSectionLine, PeriodSpan, TrackPeriod } from "@caretook/data/domain";
import type { DueDose, SchedulePass } from "@caretook/data/schema";

// Visit prep: what happened since the recipient last saw a provider, as the
// lines of a dated section put at the top of an appointment's live notes
// ("Since your last visit · Oct 12 – Nov 19"). Pure, from local data, so it
// works offline. Unit-tested in web:unit.

export type { VisitEvent, VisitWindow } from "./visitWindow";
export { DEFAULT_WINDOW_DAYS, visitWindow } from "./visitWindow";

/** The heading every prepared section starts with in English; a document holding one has been prepared before. */
export const VISIT_PREP_HEADING = visitText.text.heading;

/**
 * Every language's heading, to recognize a section whichever language it was written in: the other
 * languages' text isn't loaded, and notes keep the heading they were given.
 */
const HEADINGS = [VISIT_PREP_HEADING, "Desde tu última visita"];

// ---------------------------------------------------------------------------
// The section
// ---------------------------------------------------------------------------

/** What the section reads from an entry (a `TimelineEntry` has it all). */
export type PrepEntry = {
  id: string;
  kind: string;
  occurredAt: string;
  title: string | null;
  details: TimelineEntryDetails | null;
  cancelledAt?: string | null;
  /** When it was logged (ISO 8601), which may be long after it happened; missing or "" when unknown. */
  createdAt?: string;
};

export type PrepMedication = {
  id: string;
  name: string;
  strength: string | null;
  dose: string | null;
  status: MedicationStatus;
  schedule: MedicationSchedule;
  deletedAt: string | null;
  /** For missed doses: no slots before it was added (ISO 8601), started, or from the day it stopped ("YYYY-MM-DD"). */
  createdAt?: string | null;
  startedOn?: string | null;
  stoppedOn?: string | null;
};

export type PrepPeriod = TrackPeriod & { type: string; label: string | null; placeProviderId: string | null };

export type VisitPrepData = {
  /** Vitals, symptoms, events and medication changes from before the window (as long again) to its end. */
  entries: readonly PrepEntry[];
  /** The group's medications, deleted ones too (their changes still name them). */
  medications: readonly PrepMedication[];
  /** Medication passes, deleted ones too, for schedules. */
  passes: readonly SchedulePass[];
  /** The doses (not deleted) logged in the window, for missed doses. Left out: no missed-dose section. */
  doses?: readonly (DueDose & { createdAt?: string; updatedAt?: string })[];
  /**
   * The doses that aren't in `doses` now but may have been: deleted, or moved out of the window. When each
   * is for (where it was moved to), was first saved (by the server: later than it was logged, if that was
   * offline) and last changed.
   */
  goneDoses?: readonly { occurredAt: string; createdAt: string; updatedAt: string }[];
  /**
   * The answers before `doses` begin that a from-given interval chain goes on
   * from (`dueDoses`' `lastAnswers`). Left out: the chain is read from `doses` alone.
   */
  lastAnswers?: readonly DueDose[];
  /** The group's medication change entries over the window, deleted ones too: each day's own schedule. */
  changes?: readonly ScheduleChange[];
  /**
   * Every result on the group's lab reports, from any time: the one before the
   * window's may be long before it. Left out: no lab results section.
   */
  labs?: readonly DatedLabResult[];
  /** The care period track. */
  periods: readonly PeriodSpan<PrepPeriod>[];
  /** Provider id → name, for care periods' places. */
  placeNames: ReadonlyMap<string, string>;
  /** The appointment being prepared (left out of the events). */
  appointmentId: string;
  units: UnitChoices;
  /** The recipient's zone: dates read in it. */
  timeZone: string;
  now: Date;
};

const ms = (iso: string) => new Date(iso).getTime();
const byTime = (a: { occurredAt: string }, b: { occurredAt: string }) => ms(a.occurredAt) - ms(b.occurredAt);

const say = (words: Words) => words.of(visitText);
const localeIn = (words: Words) => words.locale ?? localeOf(words.language);

const yearFormat = dateTimeFormatOf({ year: "numeric" });
const dayFormat = dateTimeFormatOf({ month: "short", day: "numeric" });
const dayOfYearFormat = dateTimeFormatOf({ month: "short", day: "numeric", year: "numeric" });

/** "Nov 12" in the recipient's zone, with the year when it isn't `now`'s ("Nov 12, 2025"). */
const dayText = (iso: string, { timeZone, now }: Pick<VisitPrepData, "timeZone" | "now">, words: Words) => {
  const locale = localeIn(words);
  const year = yearFormat(locale, timeZone);
  const date = new Date(iso);
  const thisYear = year.format(date) === year.format(now);
  return (thisYear ? dayFormat : dayOfYearFormat)(locale, timeZone).format(date);
};

const shown = (field: VitalFieldSpec, value: number, units: UnitChoices, words: Words) =>
  toDisplay(field, value, units).toLocaleString(localeIn(words), {
    maximumFractionDigits: field.integer ? 0 : 1,
  });

const average = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * How far the average may move (canonical units) and still read as "about
 * the same": about what a second reading moments later could differ by.
 */
const STEADY_WITHIN: Record<VitalType, number> = {
  bloodPressure: 5,
  heartRate: 5,
  temperature: 0.3,
  spo2: 1,
  respiratoryRate: 2,
  weight: 1,
  bloodGlucose: 10,
  bowelMovement: Number.POSITIVE_INFINITY,
  urineOutput: 100,
  sleep: 0.5,
};

/** How the average moved: the key of the sentence that says so. */
const direction = (type: VitalType, now: number, before: number) => {
  const delta = now - before;
  if (Math.abs(delta) < STEADY_WITHIN[type]) return "steady";
  return delta > 0 ? "up" : "down";
};

type Readings<T extends VitalType> = Extract<VitalReading, { type: T }>[];

const bloodPressureLine = (
  now: Readings<"bloodPressure">,
  before: Readings<"bloodPressure">,
  words: Words,
) => {
  const t = say(words);
  const systolic = (readings: Readings<"bloodPressure">) => average(readings.map((r) => r.systolic));
  const range = (values: number[]) =>
    Math.min(...values) === Math.max(...values)
      ? `${Math.min(...values)}`
      : `${Math.min(...values)}–${Math.max(...values)}`;
  const pair = (readings: Readings<"bloodPressure">) =>
    `${Math.round(systolic(readings))}/${Math.round(average(readings.map((r) => r.diastolic)))}`;
  const line = {
    vital: labelWords({ vital }, "bloodPressure", words),
    count: now.length,
    range: `${range(now.map((r) => r.systolic))} / ${range(now.map((r) => r.diastolic))} mmHg`,
    average: pair(now),
  };
  if (!before.length) return t("vital.measured", line);
  const moved = direction("bloodPressure", systolic(now), systolic(before));
  return t(`vital.${moved}`, { ...line, was: pair(before) });
};

const bowelLine = (now: Readings<"bowelMovement">, words: Words) => {
  const t = say(words);
  const types = now.map((r) => r.bristol).filter((type): type is number => type != null);
  const line = { vital: labelWords({ vital }, "bowelMovement", words), count: now.length };
  if (!types.length) return t("bowel.untyped", line);
  const low = Math.min(...types);
  const high = Math.max(...types);
  return low === high ? t("bowel.type", { ...line, low }) : t("bowel.types", { ...line, low, high });
};

const valueOf = (r: VitalReading) => ("value" in r ? r.value : null);

const measuredLine = (
  type: VitalType,
  now: VitalReading[],
  before: VitalReading[],
  units: UnitChoices,
  words: Words,
) => {
  const t = say(words);
  const field = VITALS[type].fields[0]!;
  const unit = fieldUnitLabel(field, units);
  const number = (value: number) => shown(field, value, units, words);
  const values = now.map(valueOf).filter((v): v is number => v != null);
  const reading = { vital: labelWords({ vital }, type, words), count: now.length };
  if (!values.length) return t("vital.unmeasured", reading);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const line = {
    ...reading,
    range: withUnit(lo === hi ? number(lo) : `${number(lo)}–${number(hi)}`, unit),
    average: withUnit(number(average(values)), unit),
  };
  const was = before.map(valueOf).filter((v): v is number => v != null);
  if (!was.length) return t("vital.measured", line);
  const moved = direction(type, average(values), average(was));
  return t(`vital.${moved}`, { ...line, was: withUnit(number(average(was)), unit) });
};

const readingsOf = (entries: readonly PrepEntry[]) =>
  entries.flatMap((e) =>
    e.kind === "vital" && isVitalDetails(e.details) ? e.details.readings.filter(isKnownReading) : [],
  );

const vitalLines = (
  now: readonly PrepEntry[],
  before: readonly PrepEntry[],
  units: UnitChoices,
  words: Words,
) => {
  const current = readingsOf(now);
  const earlier = readingsOf(before);
  return VITAL_TYPES.flatMap((type) => {
    const these = current.filter((r) => r.type === type);
    if (!these.length) return [];
    const was = earlier.filter((r) => r.type === type);
    const text =
      type === "bloodPressure"
        ? bloodPressureLine(these as Readings<"bloodPressure">, was as Readings<"bloodPressure">, words)
        : type === "bowelMovement"
          ? bowelLine(these as Readings<"bowelMovement">, words)
          : measuredLine(type, these, was, units, words);
    return [text];
  });
};

/** Each test's latest result in the window and the one before it, with its name if another, from any time: flagged ones first, then by name. */
const labLines = (window: VisitWindow, data: VisitPrepData, words: Words) => {
  const t = say(words);
  // An all-day report's day is its own zone's date.
  const date = ({ occurredAt, allDay, timeZone }: DatedLabResult) =>
    dayText(occurredAt, allDay ? { timeZone, now: data.now } : data, words);
  const flagged = ({ result }: DatedLabResult) => (labFlag(result) ? 0 : 1);
  return (
    // The visit's day is the recipient's (B-3102).
    latestLabResults(data.labs ?? [], { ...window, dayZone: data.timeZone })
      // A machine order: the same section whichever language it's written in.
      .sort(
        ({ latest: a }, { latest: b }) =>
          flagged(a) - flagged(b) ||
          a.result.name.localeCompare(b.result.name, "en-US", { sensitivity: "base" }),
      )
      .map(({ latest, previous }) => {
        const line = { result: labResultLine(latest.result, words), date: date(latest) };
        if (!previous) return t("lab.latest", line);
        const reading = labReading(previous.result, words);
        const before = isSameName(latest, previous)
          ? reading
          : `${reading} · ${labSavedAs(previous.result, words)}`;
        return t("lab.latestBefore", { ...line, before, beforeDate: date(previous) });
      })
  );
};

const symptomLines = (now: readonly PrepEntry[], before: readonly PrepEntry[], words: Words) => {
  const t = say(words);
  const seenBefore = new Set(
    before.flatMap((e) =>
      e.kind === "symptom" && isSymptomDetails(e.details) ? [symptomKey(e.details.name)] : [],
    ),
  );
  const groups = new Map<string, { name: string; count: number; worst: number | null }>();
  for (const e of [...now].sort(byTime)) {
    if (e.kind !== "symptom" || !isSymptomDetails(e.details)) continue;
    const key = symptomKey(e.details.name);
    if (!key) continue;
    const group = groups.get(key) ?? { name: e.details.name.trim(), count: 0, worst: null };
    group.count++;
    // The latest spelling names it.
    group.name = e.details.name.trim();
    const severity = e.details.severity;
    if (severity != null && (group.worst == null || severity > group.worst)) group.worst = severity;
    groups.set(key, group);
  }
  return (
    [...groups.entries()]
      // A machine order: the same section whichever language it's written in.
      .sort(([, a], [, b]) => b.count - a.count || a.name.localeCompare(b.name, "en-US"))
      .map(([key, { name, count, worst }]) => {
        const isNew = !seenBefore.has(key);
        if (worst != null) return t(isNew ? "symptom.newWorst" : "symptom.worst", { name, count, worst });
        return t(isNew ? "symptom.new" : "symptom.seen", { name, count });
      })
  );
};

const medicationChangeLines = (now: readonly PrepEntry[], data: VisitPrepData, words: Words) => {
  const t = say(words);
  const byId = new Map(data.medications.map((m) => [m.id, m]));
  return [...now].sort(byTime).flatMap((e) => {
    if (e.kind !== "medicationChange") return [];
    const date = dayText(e.occurredAt, data, words);
    if (isPassMovedDetails(e.details))
      return [t("change.passMoved", { move: passMovedText(e.details, words), date })];
    if (!isMedicationChangeDetails(e.details)) return [];
    const medication = byId.get(e.details.medicationId);
    // A deleted medication took its name and this change's summary with it.
    if (medication?.deletedAt) return [t("change.removed", { date })];
    // A refill that changed nothing else isn't a change in the treatment.
    if (e.details.change === "refilled") return [];
    const change = changeText(e.details, data.passes, words, e.occurredAt);
    return [
      medication
        ? t("change.of", { medication: medicationTitle(medication), change, date })
        : t("change.ofUnknown", { change, date }),
    ];
  });
};

const currentMedicationLines = (data: VisitPrepData, words: Words) =>
  data.medications
    .filter((m) => m.status === "current" && !m.deletedAt)
    // A machine order: the same section whichever language it's written in.
    .sort((a, b) => a.name.localeCompare(b.name, "en-US", { sensitivity: "base" }))
    .map((m) =>
      // A row of fields, not a sentence.
      [medicationTitle(m), m.dose?.trim() || null, scheduleText(m.schedule, data.passes, m.dose, words)]
        .filter(Boolean)
        .join(" · "),
    );

/**
 * Missed doses in the window, per medication, most first: "Metformin 500 mg:
 * 3 not recorded, 1 refused (of 28)". Not recorded is a scheduled slot nothing answered
 * by the end of its day, against the schedule of that day (`doseSlotsBetween`);
 * skipped and refused are as logged. Today's slots still open don't count.
 */
const missedDoseLines = (window: VisitWindow, data: VisitPrepData, words: Words, total?: number) => {
  const t = say(words);
  if (!data.doses) return [];
  const slots = doseSlotsBetween({
    medications: data.medications,
    passes: data.passes,
    doses: data.doses,
    changes: data.changes,
    lastAnswers: data.lastAnswers,
    from: window.from,
    to: window.to,
    timeZone: data.timeZone,
  });
  return missedDoseCounts(slots).map((row) => {
    // Each count has a plural of its own and any may be left out, so they're a list of whole parts.
    const counts = [
      row.missed && t("missed.missed", { count: row.missed }),
      row.skipped && t("missed.skipped", { count: row.skipped }),
      row.refused && t("missed.refused", { count: row.refused }),
    ].filter(Boolean);
    return t("missed.line", {
      medication: medicationTitle(row.medication),
      counts: counts.join(", "),
      slots: total ?? row.slots,
    });
  });
};

const eventLines = (now: readonly PrepEntry[], data: VisitPrepData, skip: string | null, words: Words) => {
  const t = say(words);
  return [...now]
    .sort(byTime)
    .filter((e) => e.kind === "event" && !e.cancelledAt && e.id !== data.appointmentId && e.id !== skip)
    .map((e) => {
      const date = dayText(e.occurredAt, data, words);
      const title = e.title?.trim();
      return title ? t("event.titled", { date, title }) : t("event.untitled", { date });
    });
};

/** A stay's heading, as `periodTitle` reads: "Hospital · Cardiac unit", or Other's label alone. */
const stayTitle = ({ type, label }: PrepPeriod, words: Words) => {
  const known = isCarePeriodType(type) ? type : "other";
  if (known === "other" && label) return label;
  const name = labelWords({ periodTypeShort }, known, words);
  return label && label !== name ? `${name} · ${label}` : name;
};

const periodLines = (window: VisitWindow, data: VisitPrepData, words: Words) => {
  const t = say(words);
  return data.periods
    .filter(
      (span) =>
        span.period.type !== "home" &&
        ms(span.startsAt) < ms(window.to) &&
        (span.endsAt === null || ms(span.endsAt) > ms(window.from)),
    )
    .map((span) => {
      const place = span.period.placeProviderId ? data.placeNames.get(span.period.placeProviderId) : null;
      const stay = [stayTitle(span.period, words), place].filter(Boolean).join(" · ");
      const from = dayText(span.startsAt, data, words);
      return span.endsAt
        ? t("stay.ended", { stay, from, to: dayText(span.endsAt, data, words) })
        : t("stay.open", { stay, from });
    });
};

/** The heading: "Since your last visit · Oct 12 – Nov 19", and "(updated Nov 19)" on a rerun. */
export const visitPrepHeading = (
  window: VisitWindow,
  data: Pick<VisitPrepData, "timeZone" | "now">,
  rerun: boolean,
  words: Words = ENGLISH,
) => {
  const t = say(words);
  const range = { from: dayText(window.from, data, words), to: dayText(window.to, data, words) };
  return rerun
    ? t("titleUpdated", { ...range, updated: dayText(data.now.toISOString(), data, words) })
    : t("title", range);
};

/** Whether a document's text already holds a prepared section, in any language (so another is a rerun). */
export const hasVisitPrep = (text: string) =>
  text.split("\n").some((line) => HEADINGS.some((heading) => line.startsWith(`${heading} · `)));

/** The section's subsections, in their order: what writes them and what finds them again both read this. */
const SECTIONS = [
  "changes",
  "medications",
  "missed",
  "vitals",
  "labs",
  "symptoms",
  "events",
  "stays",
] as const;

/**
 * The section for `window`, as lines for `prependNoteSection`: the heading,
 * then, each under its own subheading and left out when empty, medication
 * changes, the current medications, missed doses (with how many were
 * skipped or refused), each measured vital's range and average
 * (with its direction against the same length of time before), each lab
 * test's latest result (with the one before it, from any time), symptoms
 * (how often, the worst severity, "new" when absent before), events, and
 * hospital or other stays that overlap the window. With nothing in any of
 * them, one line says so.
 */
export const visitPrepSection = (
  data: VisitPrepData,
  window: VisitWindow,
  { rerun = false }: { rerun?: boolean } = {},
  words: Words = ENGLISH,
): NoteSectionLine[] => {
  const from = ms(window.from);
  const to = ms(window.to);
  const beforeFrom = from - (to - from);
  const inWindow = data.entries.filter((e) => ms(e.occurredAt) >= from && ms(e.occurredAt) <= to);
  const before = data.entries.filter((e) => ms(e.occurredAt) >= beforeFrom && ms(e.occurredAt) < from);

  const t = say(words);
  const sections: Record<(typeof SECTIONS)[number], string[]> = {
    changes: medicationChangeLines(inWindow, data, words),
    medications: currentMedicationLines(data, words),
    missed: missedDoseLines(window, data, words),
    vitals: vitalLines(inWindow, before, data.units, words),
    labs: labLines(window, data, words),
    symptoms: symptomLines(inWindow, before, words),
    events: eventLines(inWindow, data, window.lastVisit?.id ?? null, words),
    stays: periodLines(window, data, words),
  };
  const filled = SECTIONS.filter((id) => sections[id].length).map((id): [string, string[]] => [
    t(`section.${id}`),
    sections[id],
  ]);
  return [
    { text: visitPrepHeading(window, data, rerun, words), style: "heading" },
    ...(filled.length
      ? filled.flatMap(([title, lines]): NoteSectionLine[] => [
          { text: title, style: "subheading" },
          ...lines.map((text): NoteSectionLine => ({ text, style: "bullet" })),
        ])
      : [{ text: t("nothing") }]),
  ];
};

/** A summary's lines when a subsection other than the current medications is filled, else null. */
export const filledSummary = (lines: NoteSectionLine[], words: Words = ENGLISH) => {
  // The subsection every summary with a current medication has, so it alone says nothing new.
  const alwaysThere = say(words)("section.medications");
  return lines.some((line) => line.style === "subheading" && line.text !== alwaysThere) ? lines : null;
};

/** A bullet as a document's text shows it. */
const BULLET = "• ";

/**
 * The prepared sections in `text` with a line prepared under them: their first
 * and last days, as their headings word them, and their lines, up to the next
 * section's heading. The prepared lines start right
 * under the heading; a list after a blank line is the notes' own.
 */
const preparedSpans = (text: string, words: Words) => {
  const t = say(words);
  const start = `${t("heading")} · `;
  const titles = new Set<string>(SECTIONS.map((section) => t(`section.${section}`)));
  const lines = text.split("\n").map((line) => line.trim());
  return lines.flatMap((line, i) => {
    if (!line.startsWith(start) || !titles.has(lines[i + 1] ?? "")) return [];
    const rest = lines.slice(i + 1);
    const next = rest.findIndex((other) => HEADINGS.some((heading) => other.startsWith(`${heading} · `)));
    const own = next < 0 ? rest : rest.slice(0, next);
    const first = own.find((other) => !titles.has(other));
    const [from, to] = line.slice(start.length).split(" – ");
    return from && to && first?.startsWith(BULLET)
      ? [{ from, to: to.replace(/ \(.*\)$/, ""), lines: own }]
      : [];
  });
};

/** How far before the window a section may start and still be found, in days. */
const EARLIER_START_DAYS = 366;

/**
 * The prepared section in `text` that covers `window` up to its last day, the
 * latest there is, or null: that day, and the section's lines (each one's, when
 * it was prepared more than once that day). It starts on the window's first day
 * or before, and ends after the last visit's day (one ending there was
 * prepared for that visit). Headings are worded as of the day they were
 * written, so the start tells a year's section from the same days' a year ago.
 */
const preparedUntil = (text: string, timeZone: string, window: VisitWindow, words: Words) => {
  const read = [words, ENGLISH].map((w) => ({ w, spans: preparedSpans(text, w) }));
  if (!read.some(({ spans }) => spans.length)) return null;
  const first = localDate(window.from, timeZone);
  const noon = (date: string) => zonedInstant(date, "12:00", timeZone);
  const covering = (day: string) =>
    read.flatMap(({ w, spans }) => {
      const worded = (date: string) => dayText(noon(date).toISOString(), { timeZone, now: noon(day) }, w);
      const last = worded(day);
      const ending = spans.filter(({ to }) => to === last);
      if (!ending.length) return [];
      const starts = new Set<string>();
      for (let back = 0; back <= EARLIER_START_DAYS; back++) starts.add(worded(addDays(first, -back)));
      return ending.filter(({ from }) => starts.has(from)).map(({ lines }) => lines);
    });
  const earliest = window.lastVisit ? addDays(first, 1) : first;
  for (let day = localDate(window.to, timeZone); day >= earliest; day = addDays(day, -1)) {
    const sections = covering(day);
    if (sections.length) return { day, sections };
  }
  return null;
};

/** Stands in a missed-dose line for how many doses there were in all: that grows each day, with nothing missed. */
const ANY_TOTAL = 987_654_321;

/** Whether `line` is `worded` (a missed-dose line with `ANY_TOTAL`), whatever its total. */
const isSameButTotal = (line: string, worded: string) => {
  const [start = "", end = ""] = worded.split(String(ANY_TOTAL));
  return (
    line.length > start.length + end.length &&
    line.startsWith(start) &&
    line.endsWith(end) &&
    /^\d+$/.test(line.slice(start.length, line.length - end.length))
  );
};

/**
 * Whether `text` holds a prepared section that still says all the visit's own
 * (`window`'s) would (`preparedUntil`): nothing a section counts happened, or
 * was logged with an earlier date, after its last day. What came on that day
 * itself may have come after it was prepared, a dose missed, skipped or
 * refused too, so the section must hold its lines. Read in `words` and in English; one in another language isn't
 * recognized. In doubt it says no: the summary then prints beside the notes,
 * where nothing is lost.
 */
export const coversVisit = (
  text: string,
  data: VisitPrepData,
  window: VisitWindow,
  words: Words = ENGLISH,
): boolean => {
  const { timeZone } = data;
  const prepared = preparedUntil(text, timeZone, window, words);
  if (!prepared) return false;
  const { day, sections } = prepared;
  const dayStart = ms(startOfDay(day, timeZone).toISOString());
  const after = ms(startOfDay(addDays(day, 1), timeZone).toISOString());
  const to = ms(window.to);
  const isAfter = (iso: string | null | undefined) => !!iso && ms(iso) >= after && ms(iso) <= to;
  const isOnDay = (iso: string | null | undefined) => !!iso && ms(iso) >= dayStart && ms(iso) < after;

  /** What `keep` keeps by any of its times: when it happened, when it was logged. */
  const only = (keep: (...times: (string | null | undefined)[]) => boolean): VisitPrepData => ({
    ...data,
    entries: data.entries.filter((e) => keep(e.occurredAt, e.createdAt)),
    labs: data.labs?.filter((lab) => keep(lab.occurredAt, lab.createdAt)),
    // A stay is news on the days it starts and ends, not on each day between.
    periods: data.periods.filter((span) => keep(span.startsAt, span.endsAt, span.period.createdAt)),
  });

  const since = only((...times) => times.some(isAfter));
  if (filledSummary(visitPrepSection({ ...since, doses: undefined }, window, {}, words), words)) return false;
  // Doses missed since are news too, by the days they were due.
  if (after <= to) {
    const later = visitPrepSection(since, { ...window, from: new Date(after).toISOString() }, {}, words);
    if (filledSummary(later, words)) return false;
  }

  const held = new Set(text.split("\n").map((line) => line.trim()));
  // The doses as they stood when the last day began: what differs since came that day. Not known once one of
  // them was logged, corrected, moved or deleted since.
  const upToDay = { ...window, to: new Date(dayStart).toISOString() };
  const isEarlier = (iso: string | undefined) => !iso || ms(iso) < dayStart;
  // For a later day, and first saved once the last day had ended: taken as counted by no section up to it. Saved
  // then but for an earlier day, it may have been logged offline and counted on that phone. One logged so and then
  // moved to a later day can't be told from a new one that was corrected, which is far more common, so it passes too.
  const isNewSince = (dose: { occurredAt: string; createdAt?: string }) =>
    ms(dose.occurredAt) >= after && !!dose.createdAt && ms(dose.createdAt) >= after;
  const earlier = data.doses?.filter((dose) => isEarlier(dose.occurredAt));
  const isKnown =
    earlier?.every((dose) => isEarlier(dose.createdAt) && isEarlier(dose.updatedAt)) &&
    // One there now for the last day or later may have been moved to it, one logged that day too.
    data.doses?.every(
      (dose) => isEarlier(dose.updatedAt) || dose.updatedAt === dose.createdAt || isNewSince(dose),
    ) &&
    data.goneDoses?.every((dose) => isEarlier(dose.updatedAt) || isNewSince(dose)) !== false;
  const until = { ...window, to: new Date(Math.min(to, after - 1)).toISOString() };
  return [words, ENGLISH].some((w) => {
    const bullets = (from: VisitPrepData) =>
      visitPrepSection({ ...from, doses: undefined }, until, {}, w).flatMap(({ text: line, style }) =>
        style === "bullet" ? [line] : [],
      );
    const without = new Set(bullets(only((...times) => !times.some(isOnDay))));
    const missed = missedDoseLines(window, data, w, ANY_TOTAL);
    const missedBefore = isKnown ? missedDoseLines(upToDay, { ...data, doses: earlier }, w, ANY_TOTAL) : [];
    // Counted, not only found: two medications of one name and strength can have the same line.
    const times = (all: string[], line: string) => all.filter((other) => other === line).length;
    // In one section: prepared again, a line stands in the older one too.
    const heldTimes = (line: string) =>
      Math.max(...sections.map((own) => own.filter((other) => isSameButTotal(other, BULLET + line)).length));
    return (
      bullets(data).every((line) => without.has(line) || held.has(BULLET + line)) &&
      missed.every((line) => times(missed, line) <= Math.max(times(missedBefore, line), heldTimes(line)))
    );
  });
};
