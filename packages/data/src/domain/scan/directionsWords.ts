import type { ScanWords } from "./words";

import { ALL_WORDS } from "./words";

/** The plain words directions are made of in these languages (`words/`), and the units, which are no language's. */
export const directionsWordsOf = (words: ScanWords): ReadonlySet<string> =>
  new Set([...words.directions, "ml", "mls", "mg", "mcg"]);

/**
 * The plain words directions are made of, English and Spanish, folded. A line
 * where most words aren't among them isn't directions: a name, an address, a
 * garbled line.
 */
export const DIRECTIONS_WORDS: ReadonlySet<string> = directionsWordsOf(ALL_WORDS);

const HANDLED_EN = "crush|chew|split|break|open|cut";
const HANDLED_ES = "triturar|masticar|partir|romper|abrir|cortar";
/**
 * How a tablet is not to be handled, or that it is swallowed whole, as a pattern's source ("do not crush or
 * chew", "Never crush", "No triturar", "swallow whole"). The one place for these words: such a caution is no
 * word of how often, so a list's line of it ends the directions and the proposed time reads past it. "No" forbids
 * in Spanish only: before an English word it says something else ("no open sores").
 */
export const HANDLING_CAUTION =
  `(?:do not|don['’]?t|never)\\s+(?:${HANDLED_EN})(?:\\s+or\\s+(?:${HANDLED_EN}))?|` +
  `no\\s+(?:${HANDLED_ES})(?:\\s+(?:o|ni)\\s+(?:${HANDLED_ES}))?|swallow whole|tragar? enter[ao]s?`;

/** "As needed", by any of its names, as the source of a pattern in small letters (`iu`). */
export const AS_NEEDED_SAID =
  "(?<![\\p{L}])(?:prn|p\\.r\\.n\\.?|(?:as|if|when) needed|as required|si es necesario|cuando sea necesario|seg[uú]n (?:sea )?necesari[oa]|(?:si|cuando|seg[uú]n) (?:se|lo) necesit[ae])(?![\\p{L}])";
const SAYS_AS_NEEDED = new RegExp(AS_NEEDED_SAID, "iu");
/** Where a sentence ends: not at the full stop of a word cut short ("1 tab. every 6 hours"). */
const SENTENCE_END = /(?<!(?<![\p{L}])(?:tabs?|caps?|comp|hrs?|h|mls?|mg|mcg|p\.r\.n))\.(?=\s)|;/iu;
/**
 * Whether directions say the medicine is taken as needed, those no schedule is proposed for included ("every 4-6
 * hours as needed"): it has no times to miss. Said with the dose, in the first sentence: a later one speaks of
 * something else ("Take with food if needed").
 */
export const saysAsNeeded = (directions: string) =>
  SAYS_AS_NEEDED.test((directions.split(SENTENCE_END)[0] ?? "").replace(/\s+/g, " "));
