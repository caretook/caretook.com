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

const AS_NEEDED =
  "prn|p\\.r\\.n\\.?|(?:as|if|when) needed|as required|si es necesario|cuando sea necesario|seg[uú]n (?:sea )?necesari[oa]";
const whole = (words: string) => `(?<![\\p{L}])(?:${words})(?![\\p{L}])`;
/** "As needed", by the names a list's rules know it, as a pattern's source (`iu`). */
export const AS_NEEDED_SAID = whole(AS_NEEDED);
/** A complaint that says when, in Spanish: "en caso de dolor", "si tiene fiebre". */
const COMPLAINT = "dolor|fiebre|n[aá]useas?|v[oó]mitos?|tos|ansiedad|insomnio|mareos?|picaz[oó]n|alergias?";
/** Those, and what else a page says for it: not in a list's rules, whose reading of a row's end would move with them. */
const SAYS_AS_NEEDED = new RegExp(
  whole(
    [
      AS_NEEDED,
      "(?:as|if|when)[ -](?:needed|required|necessary)",
      "(?:si|cuando|seg[uú]n|en caso|de)(?: (?:de|es|sea|ser|fuera|fuese))* necesari[oa]",
      "seg[uú]n (?:la )?necesidad",
      "(?:si|cuando|seg[uú]n) (?:se |lo |la )?necesit[ae]",
      "a demanda",
      `(?:en caso de|si (?:tiene|hay|siente)) (?:${COMPLAINT})`,
    ].join("|"),
  ),
  "iu",
);
/**
 * Whether directions say, anywhere in them, that the medicine is taken as needed, those no schedule is proposed
 * for included ("every 4-6 hours as needed"): it has no times to miss.
 */
export const saysAsNeeded = (directions: string) =>
  // A PDF's accents may stand apart from their letters.
  SAYS_AS_NEEDED.test(directions.normalize("NFC").replace(/\s+/g, " "));
