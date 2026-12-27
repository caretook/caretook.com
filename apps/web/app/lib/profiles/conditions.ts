import type { ConditionStatus } from "@caretook/data/schema";

import { dateTimeFormat, sortConditions } from "@caretook/data/domain";
import { profile, type Words } from "@caretook/data/i18n";
import { conditionSinceWords } from "@caretook/data/schema";
import { activeWords } from "../i18n/useWords";

// The recipient's conditions, in words: their order (active first), the
// span it covers, a condition's one-line summary and the card's states. Pure:
// web:unit tests it; the profile's card and sheets use it (and later the
// printed sheets and the assistant).

export type ConditionLike = {
  id: string;
  name: string;
  status: ConditionStatus;
  sinceYear: number | null;
  sinceMonth: number | null;
  /** When it ended, the same way: only on a resolved one. */
  endYear?: number | null;
  endMonth?: number | null;
  note: string | null;
};

/** The months' names, January first, in `words`' language. */
export const monthNames = (words: Words = activeWords()): string[] => {
  const format = dateTimeFormat(words.locale ?? words.language, { month: "long", timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, month) => format.format(Date.UTC(2000, month, 1)));
};

/** "2015", "March 2021", or null when there's no since. */
export const sinceDate = (
  { sinceYear, sinceMonth }: Pick<ConditionLike, "sinceYear" | "sinceMonth">,
  words: Words = activeWords(),
) => conditionSinceWords(sinceYear, sinceMonth, words);

/** "since 2015", "since March 2021", or null. */
export const sinceText = (
  condition: Pick<ConditionLike, "sinceYear" | "sinceMonth">,
  words: Words = activeWords(),
) => {
  const date = sinceDate(condition, words);
  return date ? words.of(profile)("conditions.since", { date }) : null;
};

/**
 * "March 2019 to June 2023", "until June 2023" with no since, and with no
 * end the since text (or null).
 */
export const spanText = (
  condition: Pick<ConditionLike, "sinceYear" | "sinceMonth" | "endYear" | "endMonth">,
  words: Words = activeWords(),
) => {
  const end = conditionSinceWords(condition.endYear, condition.endMonth, words);
  if (!end) return sinceText(condition, words);
  const start = sinceDate(condition, words);
  const t = words.of(profile);
  return start ? t("conditions.span", { start, end }) : t("conditions.until", { date: end });
};

/**
 * One line for print and the assistant: "Type 2 diabetes (since 2015;
 * diet-controlled)", "Hip fracture (resolved; March 2019 to June 2023)",
 * "Asthma".
 */
export const conditionText = (
  { name, status, note, ...dates }: Omit<ConditionLike, "id">,
  words: Words = activeWords(),
) => {
  const t = words.of(profile);
  const details = [
    status === "resolved" ? t("conditions.resolved") : null,
    spanText(dates, words),
    note?.trim() || null,
  ].filter(Boolean);
  return details.length ? t("conditions.summary", { name, details: details.join("; ") }) : name;
};

/** The card's three states: conditions on file (active and past), "No known conditions", or nothing recorded yet. */
export type ConditionState<C extends ConditionLike = ConditionLike> =
  { kind: "recorded"; active: C[]; past: C[] } | { kind: "none" } | { kind: "notRecorded" };

/** Conditions on file win over a stale "No known conditions" (adding one clears it anyway). */
export const conditionState = <C extends ConditionLike>(
  conditions: readonly C[],
  noKnownConditionsAt: string | null,
): ConditionState<C> => {
  if (!conditions.length) return noKnownConditionsAt ? { kind: "none" } : { kind: "notRecorded" };
  const sorted = sortConditions(conditions);
  return {
    kind: "recorded",
    active: sorted.filter((c) => c.status === "active"),
    past: sorted.filter((c) => c.status !== "active"),
  };
};
