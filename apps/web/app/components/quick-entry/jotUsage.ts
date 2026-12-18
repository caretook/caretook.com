import type { UsageFields } from "@caretook/data/domain";
import type { QuickEntryCard } from "./quickEntryCards";

import { secondsBucket } from "@caretook/data/domain";

// Jot's usage events, built from what its hook already knows: only the mode,
// counts, kinds and how long it took, never the line, a card's text or a
// reading's label. Pure.

type Started = {
  /** Whether Jot is the plain note box (a language its parser doesn't read). */
  plain: boolean;
  /** When the line last went from empty to typed (ms). */
  startedAt: number;
  now: number;
};

const modeOf = (plain: boolean) => (plain ? "plain" : "parsed");
const secondsSince = ({ startedAt, now }: Started) => secondsBucket(Math.max(0, now - startedAt));

/** `jot.saved`'s fields for the cards Save wrote; `chosen` is the hook's readings picked by hand. */
export const jotSaved = ({
  cards,
  chosen,
  ...started
}: Started & {
  cards: readonly Pick<QuickEntryCard, "key" | "reading">[];
  chosen: ReadonlyMap<string, number>;
}): UsageFields<"jot.saved"> => {
  const kinds = [...new Set(cards.map((card) => card.reading.kind))];
  return {
    mode: modeOf(started.plain),
    parts: cards.length <= 1 ? "one" : cards.length === 2 ? "two" : "more",
    kinds,
    kindChanged: cards.some((card) => chosen.has(card.key)),
    noteFallback: !started.plain && kinds.length === 1 && kinds[0] === "note",
    seconds: secondsSince(started),
  };
};

/** `jot.abandoned`'s fields: Jot closed with a line typed and not saved. */
export const jotAbandoned = (started: Started): UsageFields<"jot.abandoned"> => ({
  mode: modeOf(started.plain),
  seconds: secondsSince(started),
});
