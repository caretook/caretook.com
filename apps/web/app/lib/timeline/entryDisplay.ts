import type { ParsedSearch } from "@caretook/data/domain";
import type {
  ConditionChangeDetails,
  LabResultsDetails,
  TimelineEntryKind,
  UnitChoices,
} from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";
import type { AccentOrNeutral } from "~/components/ui/accents";
import type { IconChipLook } from "~/components/ui/IconChip";
import type { TimelineEntry } from "~/lib/core/rpc";

import { highlightRanges } from "@caretook/data/domain";
import { ENGLISH, entryShell, labelWords, vitalText, type Words } from "@caretook/data/i18n";
import {
  conditionChangeText,
  formatReading,
  isKnownReading,
  isLabResultsDetails,
  isNutritionDetails,
  isPaperworkDetails,
  isSymptomDetails,
  isVitalDetails,
  labFlag,
  labResultLine,
  nutritionLine,
  nutritionTitle,
} from "@caretook/data/schema";
import {
  Bandage,
  CalendarCheck,
  ClipboardPlus,
  FileText,
  FlaskConical,
  HeartPulse,
  NotebookPen,
  Pill,
  PillBottle,
  Utensils,
} from "lucide-react";
import { isUnnamedEvent } from "../live-notes/liveEntry";
import { isTimelineKind } from "./timelineFilters";
import { entryKind } from "@caretook/data/labels/timeline";

// How each kind of entry looks: an icon, and an accent in a look (its name is
// `entryKind`'s label). Accents are never status colours, so a kind doesn't
// read as urgent, and the icon and label carry the kind as well as the colour.
export type KindChip = { accent: AccentOrNeutral; look: IconChipLook };

export const KIND_META: Record<TimelineEntryKind, { Icon: LucideIcon } & KindChip> = {
  note: {
    Icon: NotebookPen,
    accent: "neutral",
    look: "solid",
  },
  symptom: {
    Icon: Bandage,
    accent: "pink",
    look: "solid",
  },
  // The Planner's colour.
  event: {
    Icon: CalendarCheck,
    accent: "orange",
    look: "solid",
  },
  vital: {
    Icon: HeartPulse,
    accent: "plum",
    look: "solid",
  },
  // Medications' colour: solid for a dose, soft for a change to the list.
  dose: { Icon: Pill, accent: "teal", look: "solid" },
  medicationChange: {
    Icon: PillBottle,
    accent: "teal",
    look: "soft",
  },
  // A condition added, changed, resolved or reactivated.
  conditionChange: {
    Icon: ClipboardPlus,
    accent: "indigo",
    look: "soft",
  },
  // A food or a drink.
  nutrition: { Icon: Utensils, accent: "lime", look: "solid" },
  // Lab results: solid, where a condition's change is soft.
  labResults: { Icon: FlaskConical, accent: "indigo", look: "solid" },
  // A paper kept from a visit or a stay: a note's neutral, soft where a note is solid.
  paperwork: { Icon: FileText, accent: "neutral", look: "soft" },
};

/** Quick entry's to-do card: a todo isn't a timeline entry, so it has no `KIND_META`. */
export const TODO_CHIP: KindChip = { accent: "orange", look: "soft" };

/** A kind the timeline shows. Rows of any other kind (a newer app's, or one not rendered yet) are skipped. */
export const isEntryKind = (value: string | null): value is TimelineEntryKind => isTimelineKind(value);

/** The most results a lab report's row shows. */
export const LAB_ROW_VALUES = 4;

/**
 * A report's lines for its row: results whose name the search matches first, then flagged ones, then the
 * rest, each group in the report's order, then "+2 more".
 */
const labRowLines = ({ results }: LabResultsDetails, words: Words, search?: ParsedSearch) => {
  const rank = (r: LabResultsDetails["results"][number]) =>
    search && highlightRanges(r.name, search).length > 0 ? 0 : labFlag(r) ? 1 : 2;
  const ranked = results.map((r) => ({ r, rank: rank(r) })).sort((a, b) => a.rank - b.rank);
  const lines = ranked.slice(0, LAB_ROW_VALUES).map(({ r }) => labResultLine(r, words));
  const more = results.length - lines.length;
  return more > 0 ? [...lines, words.of(vitalText)("lab.more", { count: more })] : lines;
};

/** What an entry says, ready to render: the same for rows and cards. A `search` only orders a lab report's lines. */
export const entrySummary = (
  entry: TimelineEntry,
  units: UnitChoices,
  words: Words = ENGLISH,
  search?: ParsedSearch,
) => {
  const symptom = isSymptomDetails(entry.details) ? entry.details : undefined;
  // A nutrition entry's line ("Ate half · 600 kcal", "240 mL") reads as a vital's readings do.
  const readings = isVitalDetails(entry.details)
    ? entry.details.readings.filter(isKnownReading).map((r) => formatReading(r, units, words))
    : entry.kind === "nutrition" && isNutritionDetails(entry.details)
      ? [nutritionLine(entry.details, units, words)]
      : entry.kind === "labResults" && isLabResultsDetails(entry.details)
        ? labRowLines(entry.details, words, search)
        : [];
  // The default title is stored in English.
  const title =
    entry.title && isUnnamedEvent(entry.kind, entry.title)
      ? labelWords({ entryKind }, "event", words)
      : entry.title;
  return {
    heading:
      (entry.kind === "symptom"
        ? symptom?.name
        : entry.kind === "nutrition"
          ? nutritionTitle(entry, words)
          : entry.kind === "paperwork"
            ? title?.trim() || labelWords({ entryKind }, "paperwork", words)
            : title) || null,
    severity: symptom?.severity ?? null,
    readings,
    // A paper's summary, apart from its text.
    summary: entry.kind === "paperwork" && isPaperworkDetails(entry.details) ? entry.details.summary : null,
    body: entry.body || null,
  };
};

// ---------------------------------------------------------------------------
// Removed names: a delete scrubs a medication or condition, names
// too, and the summaries in its change entries with it.
// ---------------------------------------------------------------------------

/** What a deleted condition reads as: its name went with it. */
export const REMOVED_CONDITION = entryShell.text.removedCondition;

/** A change row whose summary is gone: "Removed medication changed". */
export const removedChangeText = (removedName: string, words: Words = ENGLISH) =>
  words.of(entryShell)("removedChange", { name: removedName });

/**
 * What a condition change row says: its heading and lines
 * (`conditionChangeText`), or "Removed condition changed" with no lines once
 * the condition's delete has emptied its summary (`removed`).
 */
export const conditionChangeRow = (
  details: ConditionChangeDetails,
  words: Words = ENGLISH,
): { heading: string; lines: string[]; removed?: true } =>
  // A scrub may leave the name empty or drop it.
  details.conditionName?.trim()
    ? conditionChangeText(details, words)
    : {
        heading: removedChangeText(words.of(entryShell)("removedCondition"), words),
        lines: [],
        removed: true,
      };
