import type { LabResult, Language } from "@caretook/data/schema";

import { labNameRank, labTestOf, labUnitsOf, searchLabTests } from "@caretook/data/domain";
import { labTestKey } from "@caretook/data/schema";
import { NAME_SUGGESTION_LIMIT } from "../core/nameSuggestions";

// The tests to suggest as a lab's name is typed: the list's, in the group's own spelling where it has one, so
// that a test's history stays together. Pure. It only offers: any other name can be typed.

/** A test the group has a result of. */
export type OwnLabTest = Pick<LabResult, "name" | "unit">;

/** A test to pick. */
export type LabTestPick = {
  /** The name it is saved under. */
  name: string;
  /** The unit it is usually given in, none where it has none. */
  unit?: string;
  /** The other name that was typed, where the one shown isn't it ("SGPT" beside "ALT"). */
  also?: string;
};

/**
 * Up to `limit` tests for what's typed, each once: those typed in full, then those that start so, then by a later
 * word, and within each the group's own first. `own` is the group's results' tests, newest first: a test it has
 * under any of its names is shown in its newest spelling, with its last unit. Every other is shown as listed, in
 * `language`, with its usual unit. The group's tests the list doesn't hold are found by their own names.
 */
export const labTestPicks = (
  query: string,
  own: readonly OwnLabTest[],
  language: Language,
  limit = NAME_SUGGESTION_LIMIT,
): LabTestPick[] => {
  const mine = new Map<string, { name: string; unit?: string; place: number }>();
  for (const { name, unit } of own) {
    const key = keyOf(labTestOf(name)?.name, name);
    const known = mine.get(key);
    if (!known) mine.set(key, { name, ...(unit && { unit }), place: mine.size });
    else if (!known.unit && unit) known.unit = unit;
  }
  const listed = searchLabTests(query, { spanish: language === "es" }).map(({ test, name: found, rank }) => {
    const theirs = mine.get(keyOf(test.name, test.name));
    const name = theirs?.name ?? (language === "es" ? test.es : undefined) ?? test.name;
    const unit = theirs?.unit ?? labUnitsOf(test)[0];
    return {
      rank,
      place: theirs?.place ?? Infinity,
      pick: { name, ...(unit && { unit }), ...(labNameRank(query, name) === null && { also: found }) },
    };
  });
  const unlisted = [...mine.values()].flatMap(({ name, unit, place }) => {
    const rank = labTestOf(name) ? null : labNameRank(query, name);
    return rank === null ? [] : [{ rank, place, pick: { name, ...(unit && { unit }) } }];
  });
  return [...listed, ...unlisted]
    .sort((a, b) => a.rank - b.rank || (a.place === b.place ? 0 : a.place - b.place))
    .slice(0, limit)
    .map(({ pick }) => pick);
};

/** What tells the group's tests apart: the listed test, else the name itself. */
const keyOf = (listed: string | undefined, name: string) => (listed ? `listed\n${listed}` : labTestKey(name));
