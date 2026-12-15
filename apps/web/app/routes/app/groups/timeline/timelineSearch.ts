import type { EntryCondition } from "../../../../lib/timeline/timeline.sync";
import type { SearchIndexStatus } from "../../../../lib/search/search.sync";

import { entryMatchCondition } from "../../../../lib/search/search.sync";
import { parseSearch } from "@caretook/data/domain";
import { timelineFilters, type Words } from "@caretook/data/i18n";
import { activeWords } from "~/lib/i18n/useWords";

// The timeline's search (`?q=`) as its queries take it: a condition on the
// entry's id for every window (`EntryFilters.match`), and what the screen
// says about it. Pure, so web:unit tests it.

/**
 * What the search is doing:
 * - `none`: no search.
 * - `ready`: matching through the device's index.
 * - `empty`: only exclusions (`-word`), which match nothing.
 * - `preparing`: the index is being built; nothing shows until it's ready.
 * - `unavailable`: the index couldn't be built on this device.
 */
export type TimelineSearchState = "none" | "ready" | "empty" | "preparing" | "unavailable";

export type TimelineSearch = { state: TimelineSearchState; match: EntryCondition | null };

/** A condition no entry meets: the list stays empty while there's nothing to search with. */
export const NO_MATCH: EntryCondition = { sql: "0", params: [] };

const NONE: TimelineSearch = { state: "none", match: null };

/**
 * The search for `q` (from `parseFilters`) in one group, given the index's
 * status. A care period narrows through the filter choices, not here.
 */
export const timelineSearch = (groupId: string, q: string, status: SearchIndexStatus): TimelineSearch => {
  if (!q) return NONE;
  if (status === "preparing") return { state: "preparing", match: NO_MATCH };
  if (status === "unavailable") return { state: "unavailable", match: NO_MATCH };
  const match = entryMatchCondition("timeline_entry.id", groupId, parseSearch(q));
  if (!match) return { state: "empty", match: NO_MATCH };
  return { state: "ready", match };
};

/** What the list says at its end while searching (else the timeline's own). `words`: the language in use unless given. */
export const searchEndText = (words: Words = activeWords()) => words.of(timelineFilters)("search.end");

/** The status line's words for a state that shows no entries, or null. */
export const searchStateText = (state: TimelineSearchState, words: Words = activeWords()) => {
  const t = words.of(timelineFilters);
  return state === "preparing"
    ? t("search.preparing")
    : state === "unavailable"
      ? t("search.unavailable")
      : state === "empty"
        ? t("search.exclusionsOnly")
        : null;
};

/**
 * The polite announcement of a search's result: how many entries the list
 * shows ("30+" while older ones are still to load), or why it shows none.
 * Null without a search. `emptyText` is what the empty list says.
 */
export const searchAnnouncement = ({
  q,
  state,
  shown,
  hasOlder,
  emptyText,
  words = activeWords(),
}: {
  q: string;
  state: TimelineSearchState;
  shown: number;
  hasOlder: boolean;
  emptyText: string;
  words?: Words;
}) => {
  if (state === "none" || !q) return null;
  const stateText = searchStateText(state, words);
  if (stateText) return stateText;
  if (shown === 0) return emptyText;
  const t = words.of(timelineFilters);
  return hasOlder
    ? t("search.matchMore", { count: shown, text: q })
    : t("search.match", { count: shown, text: q });
};
