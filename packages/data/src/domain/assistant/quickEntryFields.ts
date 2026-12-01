import type { TIMELINE_LIMITS } from "../../db/schema/timeline/timelineEntry";

// Where a note's or event's typed words go: short ones are its title, longer
// ones its body, whole, with the title left to fill. Pure and client-safe.

/** The longest title quick entry makes from typed words, in characters. */
export const TITLE_CUT = 60;

/** The longest body. The domain takes only types from the schema: this one fails to compile if the limit changes. */
const BODY_LIMIT: (typeof TIMELINE_LIMITS)["body"] = 10_000;

/** Whether the words are too long for a title. */
export const isOverCut = (words: string) => words.length > TITLE_CUT;

/** The text, shortened with an ellipsis past `max` characters. */
export const truncate = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/**
 * The title or the text that words make: a title when they're one line of at
 * most `TITLE_CUT` characters, else a text, cut only where a body is.
 * `lineBreak`: what was typed has more than one line. `body`: the text to
 * use in place of the words measured (the whole part, its providers mentioned).
 */
export const fieldsFor = (
  words: string,
  { lineBreak = false, body = words }: { lineBreak?: boolean; body?: string } = {},
): { title: string; text: null } | { title: null; text: string } =>
  lineBreak || isOverCut(words)
    ? { title: null, text: truncate(body, BODY_LIMIT) }
    : { title: words, text: null };
