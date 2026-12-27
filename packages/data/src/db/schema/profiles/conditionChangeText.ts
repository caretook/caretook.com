import type { ConditionChangeDetails, ConditionSummary, ConditionTrackedField } from "./conditionChange";

import { dateTimeFormat } from "../../../domain/core/dateFormat";
import { conditionText } from "../../../i18n/en/conditionText";
import { conditionField } from "../../../i18n/en/labels/conditions";
import { labelWords } from "../../../i18n/labelWords";
import { ENGLISH, type Words } from "../../../i18n/words";

// How a condition change reads: the timeline's row and the assistant's text.
// Apart from the rule and its schema (`conditionChange.ts`), which the app's
// startup loads.

const monthName = (month: number, { locale = "en" }: Words) =>
  dateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, month - 1, 1));

/** "2015", "March 2021", or null (as the profile says it). */
export const conditionSinceWords = (
  sinceYear: number | null | undefined,
  sinceMonth?: number | null,
  words: Words = ENGLISH,
) => {
  if (sinceYear == null) return null;
  const year = String(sinceYear);
  return sinceMonth != null && sinceMonth >= 1 && sinceMonth <= 12
    ? words.of(conditionText)("monthOfYear", { month: monthName(sinceMonth, words), year })
    : year;
};

const fieldValue = (
  field: ConditionTrackedField,
  summary: ConditionSummary | undefined,
  words: Words,
): string => {
  const value =
    field === "since"
      ? conditionSinceWords(summary?.sinceYear, summary?.sinceMonth, words)
      : field === "end"
        ? conditionSinceWords(summary?.endYear, summary?.endMonth, words)
        : field === "managedBy"
          ? summary?.managedBy?.join(", ")
          : summary?.[field]?.trim();
  return value || words.of(conditionText)(`none.${field}`);
};

/**
 * What a condition change entry says: a heading ("Added Type 2 diabetes",
 * "Resolved Hip fracture", "Changed Asthma") and its lines. An edit's lines
 * are before → after ("Since: 2015 → 2014", "Note: none → Diet-controlled");
 * an add's one line is what was set with it ("Since 2015 · Diet-controlled ·
 * Managed by Dr. Lee").
 */
export const conditionChangeText = (
  details: ConditionChangeDetails,
  words: Words = ENGLISH,
): { heading: string; lines: string[] } => {
  const t = words.of(conditionText);
  const heading = t(`heading.${details.change}`, { name: details.conditionName });
  if (details.change === "added") {
    const after = details.after ?? {};
    const date = conditionSinceWords(after.sinceYear, after.sinceMonth, words);
    const end = conditionSinceWords(after.endYear, after.endMonth, words);
    const name = after.diagnosedBy?.trim();
    const names = after.managedBy?.join(", ");
    const line = [
      after.status === "resolved" && t("set.resolved"),
      date && t("set.since", { date }),
      end && t("set.end", { date: end }),
      after.note?.trim(),
      name && t("set.diagnosedBy", { name }),
      names && t("set.managedBy", { names }),
    ].filter(Boolean);
    return { heading, lines: line.length ? [line.join(" · ")] : [] };
  }
  const lines = (details.fields ?? []).map((field) =>
    t("edit", {
      field: labelWords({ conditionField }, field, words),
      before: fieldValue(field, details.before, words),
      after: fieldValue(field, details.after, words),
    }),
  );
  return { heading, lines };
};
