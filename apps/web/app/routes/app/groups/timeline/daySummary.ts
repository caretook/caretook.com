import type { UnitChoices, VitalFieldSpec, VitalReading, VitalType } from "@caretook/data/schema";
import type { TimelineEntry } from "../../../../lib/core/rpc";

import {
  fieldUnitLabel,
  isKnownReading,
  isNutritionDetails,
  isUnusual,
  nutritionDayText,
  symptomKey,
  symptomName,
  toDisplay,
  VITAL_TYPES,
  VITALS,
} from "@caretook/data/schema";
import type { Words } from "@caretook/data/i18n";

import { nutritionDay } from "@caretook/data/domain";
import { ENGLISH, entryMembers, labelWords, timeline } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { vitalShort } from "@caretook/data/labels/vitals";
import { formatNumber } from "../../../../lib/core/format";
import { BASELINE_DAYS, dayKeyIn, shiftDayKey } from "../../../../lib/timeline/timelineDays";

// The one line under each day's heading on the timeline: how the day went,
// from its entries and the 7 days before it. Pure, so web:unit tests it; the
// visible text and the screen-reader wording both come from here.

/** What a summary reads from an entry (a `TimelineEntry` has all of it). */
export type SummaryEntry = Pick<
  TimelineEntry,
  "kind" | "occurredAt" | "title" | "details" | "createdBy" | "cancelledAt"
>;

export type DaySummaryContext = {
  /** The viewer's units, for the vitals' ranges. */
  units: UnitChoices;
  /** A member's name ("Former member" for someone who left). */
  nameOf: (userId: string) => string;
  /** The words the line is written in; English when left out (the tests'). */
  words?: Words;
  /** The day it is now (its key), whose food and drink are "so far". */
  today?: string;
};

export type SummaryDirection = "up" | "down";

/** One piece of the line: "BP 128–141/80–88" with ↑, "Pain 6 (new)", "About 850 kcal", "Fell in bathroom", "Ann, Sam". */
export type SummaryPart = {
  kind: "vital" | "symptom" | "nutrition" | "event" | "authors";
  /** The visible text, without the arrow. */
  text: string;
  /** More that only the expanded line has room for ("calories missing on 2 of 5"). */
  detail?: string;
  /** A vital's arrow, when it's above or below the last 7 days, or in the unusual band. */
  direction?: SummaryDirection;
  /** The arrow in words, for screen readers ("higher than last week"). */
  directionLabel?: string;
  /** Stands out, so the highlights line shows it: a vital with an arrow, a new or severe symptom, a food and drink total, an event. */
  highlight?: true;
  /** A symptom's score and where it starts in `text` (the badge's place); none when it's unrated. */
  rating?: { value: number; start: number };
};

/** One line of the expanded summary: "Vitals: BP …, HR …" (`label` is its heading). */
export type SummaryLine = { label: string; parts: SummaryPart[] };

/**
 * `highlights` the parts that stand out (the day's line), `lines` the
 * expanded breakdown of everything.
 */
export type DaySummary = { highlights: SummaryPart[]; lines: SummaryLine[] };

export const ARROW: Record<SummaryDirection, string> = { up: "↑", down: "↓" };

/** Types summarised by a count rather than a trend (no typical range, values often blank). */
const COUNTED: readonly VitalType[] = ["bowelMovement", "urineOutput"];

const EMPTY: DaySummary = { highlights: [], lines: [] };

/** A symptom this severe (0–10) or worse is a highlight even when it isn't new. */
export const SEVERE_SYMPTOM = 5;

const readingsOf = (entry: SummaryEntry): VitalReading[] => {
  if (entry.kind !== "vital") return [];
  const readings = (entry.details as { readings?: unknown } | null)?.readings;
  return Array.isArray(readings)
    ? (readings as { type: string }[]).filter((r): r is VitalReading => !!r && isKnownReading(r))
    : [];
};

const symptomOf = (entry: SummaryEntry) => {
  if (entry.kind !== "symptom") return null;
  const details = entry.details as { name?: unknown; severity?: unknown } | null;
  if (typeof details?.name !== "string" || !details.name.trim()) return null;
  return {
    name: symptomName(details.name),
    severity: typeof details.severity === "number" ? details.severity : null,
  };
};

/** A reading's value for one field, canonical, or null when it's blank. */
const valueOf = (reading: VitalReading, key: VitalFieldSpec["key"]): number | null => {
  const value = (reading as Record<string, unknown>)[key];
  return typeof value === "number" ? value : null;
};

type Span = { min: number; max: number };
const widen = (span: Span | undefined, value: number): Span =>
  span ? { min: Math.min(span.min, value), max: Math.max(span.max, value) } : { min: value, max: value };

/** Each field's span over some readings of one type. */
const spansOf = (type: VitalType, readings: VitalReading[]) => {
  const spans = new Map<VitalFieldSpec["key"], Span>();
  for (const reading of readings)
    for (const field of VITALS[type].fields) {
      const value = valueOf(reading, field.key);
      if (value != null) spans.set(field.key, widen(spans.get(field.key), value));
    }
  return spans;
};

const shown = (field: VitalFieldSpec, value: number, units: UnitChoices, words: Words) =>
  formatNumber(toDisplay(field, value, units), 1, words.language);

// The en dash between two numbers is a machine format: the same in every language.
const rangeText = (field: VitalFieldSpec, span: Span, units: UnitChoices, words: Words) => {
  const min = shown(field, span.min, units, words);
  const max = shown(field, span.max, units, words);
  return min === max ? min : `${min}–${max}`;
};

const withUnit = (text: string, unit: string) =>
  unit === "" ? text : unit === "%" || unit.startsWith("/") ? `${text}${unit}` : `${text} ${unit}`;

/**
 * The arrow for one type: the unusual band first (any reading outside the
 * typical range), else the day against the previous 7 days' span (above it
 * and not below, or the other way round). None when it's within both.
 */
const directionOf = (
  type: VitalType,
  day: Map<VitalFieldSpec["key"], Span>,
  baseline: Map<VitalFieldSpec["key"], Span>,
  words: Words,
): Pick<SummaryPart, "direction" | "directionLabel"> => {
  const t = words.of(timeline);
  if (COUNTED.includes(type)) return {};
  const fields = VITALS[type].fields;
  const high = fields.some((f) => {
    const span = day.get(f.key);
    return !!span && !!f.typical && isUnusual(f, span.max) && span.max > f.typical.max;
  });
  const low = fields.some((f) => {
    const span = day.get(f.key);
    return !!span && !!f.typical && isUnusual(f, span.min) && span.min < f.typical.min;
  });
  if (high !== low) {
    const direction = high ? "up" : "down";
    return { direction, directionLabel: t(`summary.unusual.${direction}`) };
  }
  if (!baseline.size) return {};
  let above = false;
  let below = false;
  for (const f of fields) {
    const span = day.get(f.key);
    const before = baseline.get(f.key);
    if (!span || !before) continue;
    if (span.max > before.max) above = true;
    if (span.min < before.min) below = true;
  }
  if (above === below) return {};
  const direction = above ? "up" : "down";
  return { direction, directionLabel: t(`summary.week.${direction}`) };
};

const vitalPart = (
  type: VitalType,
  readings: VitalReading[],
  baseline: VitalReading[],
  units: UnitChoices,
  words: Words,
): SummaryPart => {
  const t = words.of(timeline);
  const spec = VITALS[type];
  const day = spansOf(type, readings);
  const short = labelWords({ vitalShort }, type, words);
  const head = readings.length > 1 ? t("summary.times", { vital: short, count: readings.length }) : short;
  let text: string;
  if (type === "bloodPressure") {
    const [sys, dia] = spec.fields as [VitalFieldSpec, VitalFieldSpec];
    text = t("summary.withValue", {
      head: short,
      value: `${rangeText(sys, day.get("systolic")!, units, words)}/${rangeText(dia, day.get("diastolic")!, units, words)}`,
    });
  } else if (COUNTED.includes(type)) {
    const field = spec.fields[0]!;
    const span = day.get(field.key);
    text = !span
      ? head
      : type === "bowelMovement"
        ? t("summary.withType", { head, type: rangeText(field, span, units, words) })
        : t("summary.withValue", {
            head,
            value: withUnit(rangeText(field, span, units, words), fieldUnitLabel(field, units)),
          });
  } else {
    const field = spec.fields[0]!;
    text = t("summary.withValue", {
      head: short,
      value: withUnit(rangeText(field, day.get(field.key)!, units, words), fieldUnitLabel(field, units)),
    });
  }
  const direction = directionOf(type, day, spansOf(type, baseline), words);
  return { kind: "vital", text, ...direction, ...(direction.direction && { highlight: true as const }) };
};

const byType = (entries: SummaryEntry[]) => {
  const map = new Map<VitalType, VitalReading[]>();
  for (const entry of entries)
    for (const reading of readingsOf(entry))
      map.set(reading.type, [...(map.get(reading.type) ?? []), reading]);
  return map;
};

/** First names, unless two authors share one (then their full names). */
const shortNames = (names: string[], former: string) => {
  const first = names.map((n) => (n === former ? n : (n.trim().split(/\s+/)[0] ?? n)));
  return first.map((f, i) => (first.indexOf(f) !== first.lastIndexOf(f) ? names[i]! : f));
};

/** Oldest first: the entries come newest first, and the line reads like the day. */
const oldestFirst = (entries: SummaryEntry[]) =>
  [...entries].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));

/**
 * One day's summary from its entries and the 7 days before it: each measured
 * vital type's range, with an arrow when it's in the unusual band or above or
 * below the baseline's range; the symptoms with their highest severity,
 * "(new)" when not logged in the baseline; the food and drink added up
 * (`nutritionDayText`); the events' titles (not cancelled
 * ones); and who logged (notes and doses count as logging, but aren't
 * summarised: their rows, the medication strip and pass rows cover them).
 * Highlights: vitals with an arrow, new symptoms or those of severity
 * `SEVERE_SYMPTOM` or more, food and drink totals, and events. How many
 * calories are missing, with none known, is one only when nothing else is, so
 * a day with food or drink always has a line. Nothing for a day with no
 * vitals, symptoms, food, drink or events. `isToday`: the day isn't over.
 */
export const daySummary = (
  dayEntries: SummaryEntry[],
  baselineEntries: SummaryEntry[],
  context: DaySummaryContext,
  isToday = false,
): DaySummary => {
  const words = context.words ?? ENGLISH;
  const t = words.of(timeline);
  const entries = oldestFirst(dayEntries);

  const readings = byType(entries);
  const before = byType(baselineEntries);
  const vitals = VITAL_TYPES.filter((type) => readings.has(type)).map((type) =>
    vitalPart(type, readings.get(type)!, before.get(type) ?? [], context.units, words),
  );

  const seenBefore = new Set(baselineEntries.map(symptomOf).flatMap((s) => (s ? [symptomKey(s.name)] : [])));
  const symptoms = new Map<string, { name: string; severity: number | null }>();
  for (const s of entries.map(symptomOf)) {
    if (!s) continue;
    const key = symptomKey(s.name);
    const was = symptoms.get(key);
    const severity =
      was?.severity == null
        ? s.severity
        : s.severity == null
          ? was.severity
          : Math.max(was.severity, s.severity);
    // The latest spelling names it.
    symptoms.set(key, { name: s.name, severity });
  }
  const symptomParts: SummaryPart[] = [...symptoms]
    .sort(([, a], [, b]) => (b.severity ?? -1) - (a.severity ?? -1))
    .map(([key, s]): SummaryPart => {
      const isNew = !seenBefore.has(key);
      const what = `${s.name}${s.severity == null ? "" : ` ${s.severity}`}`;
      const text = isNew ? t("summary.newSymptom", { what }) : what;
      return {
        kind: "symptom",
        text,
        ...(s.severity != null && {
          rating: { value: s.severity, start: text.indexOf(what) + s.name.length + 1 },
        }),
        ...((isNew || (s.severity ?? 0) >= SEVERE_SYMPTOM) && { highlight: true as const }),
      };
    });

  const eaten = nutritionDay(
    entries.flatMap((e) => (e.kind === "nutrition" && isNutritionDetails(e.details) ? [e.details] : [])),
  );
  const totals = eaten ? nutritionDayText(eaten, context.units, words) : [];

  const events: SummaryPart[] = entries
    .filter((e) => e.kind === "event" && !e.cancelledAt)
    .map((e) => ({
      kind: "event",
      text: e.title?.trim() || labelWords({ entryKind }, "event", words),
      highlight: true as const,
    }));

  if (!vitals.length && !symptomParts.length && !totals.length && !events.length) return EMPTY;

  const standsOut = [...vitals, ...symptomParts, ...totals, ...events].some((part) => part.highlight);
  const nutrition = totals.map(({ highlight, ...part }): SummaryPart => ({
    kind: "nutrition",
    ...part,
    ...((highlight || !standsOut) && { highlight: true as const }),
  }));

  const authorIds = [...new Set(entries.map((e) => e.createdBy).filter(Boolean))];
  const authors: SummaryPart[] = authorIds.length
    ? [
        {
          kind: "authors",
          text: shortNames(authorIds.map(context.nameOf), words.of(entryMembers)("person.former")).join(", "),
        },
      ]
    : [];

  const lines: SummaryLine[] = [
    { label: t("summary.lines.vitals"), parts: vitals },
    { label: t("summary.lines.symptoms"), parts: symptomParts },
    { label: t(isToday ? "summary.lines.nutritionToday" : "summary.lines.nutrition"), parts: nutrition },
    { label: t("summary.lines.events"), parts: events },
    { label: t("summary.lines.loggedBy"), parts: authors },
  ].filter((line) => line.parts.length);
  return { highlights: lines.flatMap((l) => l.parts.filter((p) => p.highlight)), lines };
};

/**
 * Each day's summary (by its key in `timeZone`, the timeline's sections),
 * from one list of entries covering those days and the 7 days before the
 * oldest (`baselineStart`).
 */
export const summariesByDay = (
  entries: SummaryEntry[],
  dayKeys: string[],
  timeZone: string,
  context: DaySummaryContext,
): Map<string, DaySummary> => {
  const byDay = new Map<string, SummaryEntry[]>();
  for (const entry of entries) {
    const key = dayKeyIn(entry.occurredAt, timeZone);
    byDay.set(key, [...(byDay.get(key) ?? []), entry]);
  }
  const summaries = new Map<string, DaySummary>();
  for (const key of new Set(dayKeys)) {
    const baseline = Array.from(
      { length: BASELINE_DAYS },
      (_, i) => byDay.get(shiftDayKey(key, -(i + 1))) ?? [],
    );
    summaries.set(key, daySummary(byDay.get(key) ?? [], baseline.flat(), context, key === context.today));
  }
  return summaries;
};

/** The whole summary as one sentence, for a test or a label: "BP 128/82 ↑ · Pain 6 (new)". */
export const summaryText = (parts: SummaryPart[]) =>
  parts.map((p) => (p.direction ? `${p.text} ${ARROW[p.direction]}` : p.text)).join(" · ");

/** The summary as screen readers hear it, the arrows in words: "BP 150/90, higher than last week; Pain 6 (new); Ann, Sam". */
export const summaryLabel = (parts: SummaryPart[]) =>
  parts.map((p) => (p.directionLabel ? `${p.text}, ${p.directionLabel}` : p.text)).join("; ");
