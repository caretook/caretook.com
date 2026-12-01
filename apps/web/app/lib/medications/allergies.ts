import type { AllergySeverity } from "@caretook/data/schema";

import { foldSearchText } from "@caretook/data/domain";
import { ENGLISH, findText, medications, type Words } from "@caretook/data/i18n";
import { allergySeverity } from "@caretook/data/labels/allergies";
import { activeWords } from "../i18n/useWords";

// The recipient's allergies, in words: one line per allergy, the region's
// three states, and the medication form's warning. Pure: web:unit tests it;
// the list, a medication's page, the allergies sheet, the printed sheets and
// the name field use it.

export type AllergyLike = {
  id: string;
  substance: string;
  reaction: string | null;
  severity: AllergySeverity;
};

export const SEVERITY_LABELS: Record<AllergySeverity, string> = allergySeverity;

const SEVERITY_RANK: Record<AllergySeverity, number> = { severe: 0, moderate: 1, mild: 2, unknown: 3 };

// Fixed, not the language in use: everyone in the group, and every printed sheet, has one order.
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** Most severe first, then by substance: what's seen first is what matters most. */
export const sortAllergies = <A extends AllergyLike>(allergies: readonly A[]): A[] =>
  [...allergies].sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      collator.compare(a.substance, b.substance) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

/** One allergy without its reaction: "Penicillin (severe)", or just "Sulfa" when the severity isn't known. */
const matchText = ({ substance, severity }: Omit<AllergyLike, "id">, words: Words) =>
  words.of(findText)(`allergy.match.${severity}`, { substance });

/** "Penicillin (hives, severe)", "Sulfa (rash)", "Latex (severe)", "Peanuts". */
export const allergyText = (allergy: Omit<AllergyLike, "id">, words: Words = activeWords()) => {
  const { substance, severity } = allergy;
  const reaction = allergy.reaction?.trim();
  return reaction
    ? words.of(medications)(`allergies.withReaction.${severity}`, { substance, reaction })
    : matchText(allergy, words);
};

/** The region's three states: allergies on file, "No known allergies", or nothing recorded yet. */
export type AllergyState<A extends AllergyLike = AllergyLike> =
  { kind: "recorded"; allergies: A[] } | { kind: "none" } | { kind: "notRecorded" };

/** Allergies on file win over a stale "No known allergies" (adding one clears it anyway). */
export const allergyState = <A extends AllergyLike>(
  allergies: readonly A[],
  noKnownAllergiesAt: string | null,
): AllergyState<A> =>
  allergies.length
    ? { kind: "recorded", allergies: sortAllergies(allergies) }
    : noKnownAllergiesAt
      ? { kind: "none" }
      : { kind: "notRecorded" };

// In English, for callers that don't translate yet: `allergies.none` and `allergies.notRecorded` are the keys.
export const NO_KNOWN_ALLERGIES = "No known allergies";
export const ALLERGIES_NOT_RECORDED = "Allergies not recorded";

/** The region's line: "Penicillin (hives, severe) · Sulfa", "No known allergies" or "Allergies not recorded". */
export const allergySummary = (state: AllergyState, words: Words = activeWords()) =>
  state.kind === "recorded"
    ? state.allergies.map((allergy) => allergyText(allergy, words)).join(" · ")
    : state.kind === "none"
      ? words.of(medications)("allergies.none")
      : words.of(medications)("allergies.notRecorded");

const foldedWords = (text: string) =>
  foldSearchText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const allIn = (needles: readonly string[], haystack: ReadonlySet<string>) =>
  needles.length > 0 && needles.every((w) => haystack.has(w));

/**
 * The allergies a medication's name matches, in `sortAllergies` order. Case
 * and accents are folded, and words are whole: every word of the substance
 * is in the name ("Penicillin" on "Penicillin VK"), or every word of the
 * name is in the substance ("Sulfa" on "Sulfa drugs"). "Penicillin" never
 * matches "Amoxicillin": plain words, no drug families.
 */
export const allergyMatches = <A extends AllergyLike>(name: string, allergies: readonly A[]): A[] => {
  const nameWords = foldedWords(name);
  if (!nameWords.length) return [];
  const nameSet = new Set(nameWords);
  return sortAllergies(
    allergies.filter((a) => {
      const substance = foldedWords(a.substance);
      return allIn(substance, nameSet) || allIn(nameWords, new Set(substance));
    }),
  );
};

/**
 * The name field's warning, or null: "Matches an allergy on file: Penicillin
 * (severe)". It never says a name is safe, and it never blocks a save.
 */
export const allergyWarning = (matches: readonly AllergyLike[], words: Words = ENGLISH) =>
  matches.length === 0
    ? null
    : words.of(findText)("allergy.warning", {
        count: matches.length,
        list: matches.map((match) => matchText(match, words)).join(", "),
      });
