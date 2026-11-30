import type { ConditionStatus } from "@caretook/data/schema";

import { sortConditions } from "@caretook/data/domain";
import { ENGLISH, profile, type Words } from "@caretook/data/i18n";
import { conditionStatus } from "@caretook/data/labels/conditions";
import { conditionSinceWords } from "@caretook/data/schema";
import { activeWords } from "../i18n/useWords";

// The recipient's conditions, in words: their order (active first), the
// "since" text, a condition's one-line summary and the card's states. Pure:
// web:unit tests it; the profile's card and sheets use it (and later the
// printed sheets and the assistant).

export type ConditionLike = {
  id: string;
  name: string;
  status: ConditionStatus;
  sinceYear: number | null;
  sinceMonth: number | null;
  note: string | null;
};

export const CONDITION_STATUS_LABELS: Record<ConditionStatus, string> = conditionStatus;

/** The months' names, January first, in `words`' language. */
export const monthNames = (words: Words = activeWords()): string[] => {
  const format = new Intl.DateTimeFormat(words.locale ?? words.language, { month: "long", timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, month) => format.format(Date.UTC(2000, month, 1)));
};

/** The same in English: a form that follows the language uses `monthNames`. */
export const MONTH_NAMES: readonly string[] = monthNames(ENGLISH);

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
 * One line for print and the assistant: "Type 2 diabetes (since 2015;
 * diet-controlled)", "Hip fracture (resolved; since March 2019)",
 * "Asthma".
 */
export const conditionText = (
  { name, status, sinceYear, sinceMonth, note }: Omit<ConditionLike, "id">,
  words: Words = activeWords(),
) => {
  const t = words.of(profile);
  const details = [
    status === "resolved" ? t("conditions.resolved") : null,
    sinceText({ sinceYear, sinceMonth }, words),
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

/** English: a screen says `profile`'s `conditions.none` and `conditions.notRecorded`. */
export const NO_KNOWN_CONDITIONS = profile.text.conditions.none;
export const CONDITIONS_NOT_RECORDED = profile.text.conditions.notRecorded;
