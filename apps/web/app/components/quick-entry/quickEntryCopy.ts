import type { QuickEntryMedication, QuickEntryProvider } from "@caretook/data/schema";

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

/** A Go to line for a day after today. */
export const GO_TO_AHEAD = "The timeline ends today.";

/** What a reader's line says instead of cards: they can view the group but not add to it. */
export const READER_REFUSAL = "You can view this care group, so nothing you type here is saved.";
