import type { ConditionChangeDetails, TimelineEntryKind, UnitChoices } from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";
import type { AccentOrNeutral } from "~/components/ui/accents";
import type { IconChipLook } from "~/components/ui/IconChip";
import type { TimelineEntry } from "~/lib/core/rpc";

import { ENGLISH, entryShell, labelWords, type Words } from "@caretook/data/i18n";
import {
  conditionChangeText,
  formatReading,
  isKnownReading,
  isSymptomDetails,
  isVitalDetails,
  TIMELINE_LIMITS,
} from "@caretook/data/schema";
import {
  Bandage,
  CalendarCheck,
  ClipboardPlus,
  HeartPulse,
  NotebookPen,
  Pill,
  PillBottle,
} from "lucide-react";
import { isUnnamedEvent } from "../live-notes/liveEntry";
import { isTimelineKind } from "./timelineFilters";
import { entryKind, entryKinds } from "@caretook/data/labels/timeline";

// How each kind of entry looks: label, icon, and an accent in a look. Accents
// are never status colours, so a kind doesn't read as urgent, and the icon and
// label carry the kind as well as the colour.
export type KindChip = { accent: AccentOrNeutral; look: IconChipLook };

export const KIND_META: Record<
  TimelineEntryKind,
  { label: string; plural: string; Icon: LucideIcon } & KindChip
> = {
  note: {
    label: entryKind.note,
    plural: entryKinds.note,
    Icon: NotebookPen,
    accent: "neutral",
    look: "solid",
  },
  symptom: {
    label: entryKind.symptom,
    plural: entryKinds.symptom,
    Icon: Bandage,
    accent: "pink",
    look: "solid",
  },
  // The Planner's colour.
  event: {
    label: entryKind.event,
    plural: entryKinds.event,
    Icon: CalendarCheck,
    accent: "orange",
    look: "solid",
  },
  vital: {
    label: entryKind.vital,
    plural: entryKinds.vital,
    Icon: HeartPulse,
    accent: "plum",
    look: "solid",
  },
  // Medications' colour: solid for a dose, soft for a change to the list.
  dose: { label: entryKind.dose, plural: entryKinds.dose, Icon: Pill, accent: "teal", look: "solid" },
  medicationChange: {
    label: entryKind.medicationChange,
    plural: entryKinds.medicationChange,
    Icon: PillBottle,
    accent: "teal",
    look: "soft",
  },
  // A condition added, changed, resolved or reactivated.
  conditionChange: {
    label: entryKind.conditionChange,
    plural: entryKinds.conditionChange,
    Icon: ClipboardPlus,
    accent: "indigo",
    look: "soft",
  },
};

/** Quick entry's to-do card: a todo isn't a timeline entry, so it has no `KIND_META`. */
export const TODO_CHIP: KindChip = { accent: "orange", look: "soft" };

/** A kind the timeline shows. Rows of any other kind (a newer app's, or one not rendered yet) are skipped. */
export const isEntryKind = (value: string | null): value is TimelineEntryKind => isTimelineKind(value);

/** What an entry says, ready to render: the same for rows and cards. */
export const entrySummary = (entry: TimelineEntry, units: UnitChoices, words: Words = ENGLISH) => {
  const symptom = isSymptomDetails(entry.details) ? entry.details : undefined;
  const readings = isVitalDetails(entry.details)
    ? entry.details.readings.filter(isKnownReading).map((r) => formatReading(r, units, words))
    : [];
  // The default title is stored in English.
  const title =
    entry.title && isUnnamedEvent(entry.kind, entry.title)
      ? labelWords({ entryKind }, "event", words)
      : entry.title;
  return {
    heading: (entry.kind === "symptom" ? symptom?.name : title) || null,
    severity: symptom?.severity != null ? `${symptom.severity}/${TIMELINE_LIMITS.severityMax}` : null,
    readings,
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
