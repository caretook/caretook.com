import type {
  ConditionChangeDetails,
  ConditionChangeType,
  ConditionSummary,
  ConditionTrackedField,
} from "./conditionChange";
import type { ConditionStatus } from "./recipientCondition";

import { conditionChange as changeHeads, conditionField } from "../../../i18n/en/labels/conditions";

// How a condition change reads: the timeline's row and the assistant's text.
// Apart from the rule and its schema (`conditionChange.ts`), which the app's
// startup loads.

const monthName = (month: number) =>
  new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, month - 1, 1));

/** "2015", "March 2021", or null (as the profile says it). */
export const conditionSinceWords = (sinceYear: number | null | undefined, sinceMonth?: number | null) => {
  if (sinceYear == null) return null;
  return sinceMonth != null && sinceMonth >= 1 && sinceMonth <= 12
    ? `${monthName(sinceMonth)} ${sinceYear}`
    : String(sinceYear);
};

const FIELD_LABELS: Record<ConditionTrackedField, string> = conditionField;

const fieldValue = (field: ConditionTrackedField, summary: ConditionSummary | undefined) => {
  const value =
    field === "since"
      ? conditionSinceWords(summary?.sinceYear, summary?.sinceMonth)
      : field === "managedBy"
        ? summary?.managedBy?.join(", ")
        : summary?.[field]?.trim();
  return value || "none";
};

const HEADS: Record<ConditionChangeType, string> = changeHeads;

const STATUS_WORDS: Record<ConditionStatus, string | null> = { active: null, resolved: "Resolved" };

/**
 * What a condition change entry says: a heading ("Added Type 2 diabetes",
 * "Resolved Hip fracture", "Changed Asthma") and its lines. An edit's lines
 * are before → after ("Since: 2015 → 2014", "Note: none → Diet-controlled");
 * an add's one line is what was set with it ("Since 2015 · Diet-controlled ·
 * Managed by Dr. Lee").
 */
export const conditionChangeText = (
  details: ConditionChangeDetails,
): { heading: string; lines: string[] } => {
  const heading = `${HEADS[details.change]} ${details.conditionName}`;
  if (details.change === "added") {
    const after = details.after ?? {};
    const since = conditionSinceWords(after.sinceYear, after.sinceMonth);
    const line = [
      after.status ? STATUS_WORDS[after.status] : null,
      since && `Since ${since}`,
      after.note?.trim() || null,
      after.diagnosedBy?.trim() ? `Diagnosed by ${after.diagnosedBy.trim()}` : null,
      after.managedBy?.length ? `Managed by ${after.managedBy.join(", ")}` : null,
    ].filter(Boolean);
    return { heading, lines: line.length ? [line.join(" · ")] : [] };
  }
  const lines = (details.fields ?? []).map(
    (field) =>
      `${FIELD_LABELS[field]}: ${fieldValue(field, details.before)} → ${fieldValue(field, details.after)}`,
  );
  return { heading, lines };
};
