import type { ConditionStatus, QuickEntryMedication, QuickEntryProvider } from "@caretook/data/schema";

import { sortConditions } from "@caretook/data/domain";

/** The feature name wherever the app says it. */
export const JOT = "Jot";

// This module is imported by the `/app` layout's Jot button, so it holds no catalog text: the words the
// screens show are in the `jot` catalog (`quickEntryText`). The English constants below are what other
// code and the tests compare with, kept equal to the catalog (`quickEntryCopy.test.ts`); the lines of
// examples are what the English parser reads.

/** The still prompt in the empty box. */
export const QUICK_ENTRY_PLACEHOLDER = "Jot down what happened…";

/** The names the examples use when the group has none of its own (fictional). */
export const EXAMPLE_PROVIDER = "Dr Lee";
export const EXAMPLE_MEDICATION = "metformin";

type NamedProvider = Pick<QuickEntryProvider, "name" | "type">;
type NamedMedication = Pick<QuickEntryMedication, "name">;

const named = <T extends { name: string }>(rows: readonly T[]) => rows.filter((r) => r.name.trim());

/** The provider a line names: the group's first clinician, else its first provider. */
const providerFor = (providers: readonly NamedProvider[]) => {
  const people = named(providers);
  return (people.find((p) => p.type === "clinician") ?? people[0])?.name.trim();
};
const medicationFor = (medications: readonly NamedMedication[]) => named(medications)[0]?.name.trim();

/**
 * Lines to try: the tips panel lists them, and the box's description reads
 * them. They name the group's own first clinician (else its first provider)
 * and first current medication, else the fictional defaults. Each parses as
 * the kind it shows; "gave …" is a dose once the group has that medication,
 * and the fictional provider's line says "event", since a name that isn't in
 * the group reads as a note. The last line is three entries.
 */
export function quickEntryExamples({
  providers = [],
  medications = [],
}: {
  providers?: readonly NamedProvider[];
  medications?: readonly NamedMedication[];
} = {}) {
  const provider = providerFor(providers);
  const medication = medicationFor(medications);
  const gave = `gave ${medication ?? EXAMPLE_MEDICATION}`;
  return [
    "bp 130/85 hr 72",
    `${gave} at 8am`,
    "pain 4 left knee",
    `${provider ?? `event ${EXAMPLE_PROVIDER}`} Friday 2pm`,
    "to-do call pharmacy tomorrow",
    `${gave}, bp 130/85, slept well`,
  ] as const;
}

/** Try Jot's heading, for the page that hosts it (`TryJot` has none of its own). */
export const TRY_JOT_TITLE = "Jot it down";

/** Try Jot's one line when the group has no record to name. */
export const TRY_LINE_WITHOUT_RECORDS = "bp 130/85 hr 72";

/** What the parser splits a line on: a name holding one would come apart in it. */
const SPLITS_LINE = /[,;&+\r\n]|\b(?:and|then)\b/i;

/**
 * The lines Try Jot offers, from the group's own records: a dose, an event
 * with a provider, a note about an active condition, and a dose, a vital and
 * a note at once. A line whose record is missing is left out, and a name the
 * parser would split is passed over for the next. With none left, one line
 * that needs no record. Each parses as the kind it shows.
 */
export const tryJotLines = ({
  providers,
  medications,
  conditions,
}: {
  providers: readonly NamedProvider[];
  medications: readonly NamedMedication[];
  conditions: readonly (Parameters<typeof sortConditions>[0][number] & { status: ConditionStatus })[];
}): string[] => {
  const whole = <T extends { name: string }>(rows: readonly T[]) =>
    named(rows).filter((r) => !SPLITS_LINE.test(r.name.trim()));
  const provider = providerFor(whole(providers));
  const medication = medicationFor(whole(medications));
  const active = sortConditions(conditions.filter((c) => c.status === "active"));
  const condition = whole(active)[0]?.name.trim();
  const lines = [
    medication && `gave ${medication} at 8am`,
    provider && `${provider} Friday 2pm`,
    condition && `note: ${condition} was worse this morning`,
    medication && `gave ${medication} at 8am, bp 130/85, slept well`,
  ].filter((line): line is string => !!line);
  return lines.length ? lines : [TRY_LINE_WITHOUT_RECORDS];
};

/** A Go to line for a day after today. */
export const GO_TO_AHEAD = "The timeline ends today.";

/** What a reader's line says instead of cards: they can view the group but not add to it. */
export const READER_REFUSAL = "You can view this care group, so nothing you type here is saved.";
