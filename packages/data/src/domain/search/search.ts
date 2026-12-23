// The search query language, shared by the device (SQLite FTS5) and the
// server (Postgres full-text search). Pure and client-safe.
//
//   words        every word must match, each as a prefix ("pres" finds "pressure")
//   "a phrase"   the words in order
//   -word        leaves out entries with that word (or -"a phrase")
//
// Anything else (operators, punctuation, an unbalanced quote) is plain text,
// never syntax that can fail. Case and accents are folded here; stemming
// ("walked" finds "walking") is the tokenizer's (FTS5 `porter`, Postgres
// `english`). This module is the only place a match string is built.

import { TS_STOP_WORDS } from "./searchStopWords";

/** Longest query text read; the rest is ignored. */
export const SEARCH_MAX_LENGTH = 200;
/** Most terms (included and excluded) read; more are ignored, keeping the match expression small. */
export const SEARCH_MAX_TERMS = 12;

/**
 * One searched-for thing: a word, or several words that must be adjacent and
 * in order (a quoted phrase, or a typed word with punctuation inside, such
 * as "O'Brien" or "x-ray", which the tokenizers split too). `prefix`: the
 * last word may be the start of a longer one. `hyphens`: the indexes of the
 * words typed with a hyphen right before them ("x-ray" → [1]); left out when
 * there are none. Only the Postgres query reads it.
 */
export type SearchTerm = { words: string[]; prefix: boolean; hyphens?: number[] };

export type ParsedSearch = { include: SearchTerm[]; exclude: SearchTerm[] };

/** Lowercase, without accents (NFKD, combining marks dropped). */
export const foldSearchText = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();

/** The words of a piece of text, as the tokenizers see them (runs of letters and digits), and which follow a hyphen. */
const wordsOf = (text: string): Pick<SearchTerm, "words" | "hyphens"> => {
  const folded = foldSearchText(text);
  const words: string[] = [];
  const hyphens: number[] = [];
  let end = -1;
  for (const m of folded.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (words.length && folded.slice(end, m.index) === "-") hyphens.push(words.length);
    words.push(m[0]);
    end = m.index + m[0].length;
  }
  return hyphens.length ? { words, hyphens } : { words };
};

/**
 * Read what the user typed. Never fails: text it can't read as syntax is
 * read as words.
 */
export const parseSearch = (text: string): ParsedSearch => {
  const input = text.slice(0, SEARCH_MAX_LENGTH);
  const include: SearchTerm[] = [];
  const exclude: SearchTerm[] = [];
  const add = (
    term: ReturnType<typeof wordsOf>,
    { exclude: excluded, prefix }: { exclude: boolean; prefix: boolean },
  ) => {
    if (!term.words.length || include.length + exclude.length >= SEARCH_MAX_TERMS) return;
    // An excluded word is excluded as typed (with its word forms), never as a prefix.
    (excluded ? exclude : include).push({ ...term, prefix: prefix && !excluded });
  };

  // A quoted phrase (with an optional leading "-"), or a run of anything but
  // spaces and quotes. A quote with no closing partner falls through to the
  // second branch, so its words are read as plain words.
  const token = /(-?)"([^"]*)"|[^\s"]+/gu;
  for (const m of input.matchAll(token)) {
    if (m[2] !== undefined) {
      add(wordsOf(m[2]), { exclude: m[1] === "-", prefix: false });
      continue;
    }
    const raw = m[0];
    const excluded = raw.length > 1 && raw.startsWith("-") && /[\p{L}\p{N}]/u.test(raw[1] ?? "");
    const words = wordsOf(excluded ? raw.slice(1) : raw);
    // Several words from one typed token ("o'brien") stay together, as the tokenizers keep them adjacent.
    add(words, { exclude: excluded, prefix: true });
  }
  return { include, exclude };
};

/** Nothing to look for: no words, or only exclusions. Such a search matches nothing. */
export const isEmptySearch = (parsed: ParsedSearch) => parsed.include.length === 0;

/**
 * Endings a partly typed word may be on its way to. A stemming tokenizer
 * indexes "walking" as "walk", so the prefix "walki" matches nothing;
 * completing it to "walking" (which the tokenizer then stems) finds it.
 */
const ENDINGS = ["ing", "ed", "ies", "ation", "ness", "ment", "ly"];
const MIN_STEM = 3;

/**
 * A prefix word and the words it may be the start of whose stems it runs
 * past: "walki" → ["walki", "walking", "walkies"]. The tokenizer stems each
 * one, so together they match what the typed prefix alone would miss.
 */
export const prefixForms = (word: string): string[] => {
  const forms = new Set([word]);
  for (const ending of ENDINGS) {
    for (let k = ending.length - 1; k >= 1; k--) {
      const typed = ending.slice(0, k);
      if (word.endsWith(typed) && word.length - k >= MIN_STEM) forms.add(word + ending.slice(k));
    }
  }
  return [...forms];
};

/** Whether a term's words are in the text's, adjacent and in order; the last may be the start of a longer one. */
const termIn = ({ words, prefix }: SearchTerm, text: readonly string[]) =>
  text.some((_, at) =>
    words.every((word, i) => {
      const found = text[at + i];
      return found === word || (prefix && i === words.length - 1 && !!found?.startsWith(word));
    }),
  );

/**
 * Whether a search finds something that isn't in an index, by its fields, as
 * the index would but for the word forms: every included term in a field, no
 * excluded one in any. An empty search finds nothing.
 */
export const matchesSearch = (parsed: ParsedSearch, fields: readonly string[]) => {
  const texts = fields.map((field) => wordsOf(field).words);
  const has = (term: SearchTerm) => texts.some((text) => termIn(term, text));
  return !isEmptySearch(parsed) && parsed.include.every(has) && !parsed.exclude.some(has);
};

// ---------------------------------------------------------------------------
// SQLite FTS5
// ---------------------------------------------------------------------------

/** Words are letters and digits only, but quote them anyway: FTS5 reads bare AND, OR, NOT and NEAR as operators. */
const ftsString = (words: string[]) => `"${words.join(" ").replace(/"/g, '""')}"`;

const ftsTerm = (term: SearchTerm) => {
  if (!term.prefix) return ftsString(term.words);
  if (term.words.length > 1) return `${ftsString(term.words)}*`;
  const forms = prefixForms(term.words[0]!);
  const alternatives = forms.map((form) => `${ftsString([form])}*`);
  return alternatives.join(" OR ");
};

export type FtsMatchOptions = {
  /** Match the included terms in these columns only (exclusions still apply to every column). */
  columns?: string[];
};

/**
 * The FTS5 MATCH expression for a search, or null for an empty search
 * (which matches nothing: don't query). Pass it as a bound parameter.
 */
export const toFtsMatch = (parsed: ParsedSearch, { columns }: FtsMatchOptions = {}): string | null => {
  if (isEmptySearch(parsed)) return null;
  let match = parsed.include.map((term) => `(${ftsTerm(term)})`).join(" AND ");
  if (columns?.length) match = `({${columns.join(" ")}} : (${match}))`;
  else if (parsed.include.length > 1) match = `(${match})`;
  for (const term of parsed.exclude) match += ` NOT (${ftsString(term.words)})`;
  return match;
};

// ---------------------------------------------------------------------------
// Postgres tsquery
// ---------------------------------------------------------------------------

/** A quoted lexeme. Words are letters and digits only; quotes are doubled anyway. */
const tsLexeme = (word: string, prefix = false) => `'${word.replace(/'/g, "''")}'${prefix ? ":*" : ""}`;

/** Most spellings of one phrase tried (the plain one included), so a long phrase can't grow the query without bound. */
const MAX_SPELLINGS = 8;
/** Letters of a word that the hyphenated token holding it must start with (more when those spell a stop word). */
const COMPOUND_PREFIX = 4;

const isNumber = (word: string) => /^\p{Nd}+$/u.test(word);

/**
 * How a hyphenated token holding this word first starts: its first letters,
 * because the parts are stemmed and the whole isn't ("dizzy-spell" holds
 * "dizzi"), and never a final "y", which stems to "i". Never a stop word
 * either ("withdrawal" → "withd"), which the query would drop.
 */
const compoundStart = (word: string) => {
  const letters = [...word];
  for (let n = COMPOUND_PREFIX; n <= Math.max(letters.length, COMPOUND_PREFIX); n++) {
    const start = letters.slice(0, n).join("").replace(/(.)y$/u, "$1");
    if (!TS_STOP_WORDS.has(start)) return start;
  }
  return word;
};

/**
 * A phrase's words from `at`, where the indexed text may have a hyphen: their
 * lexemes and where the next word is, or null when there is no such reading.
 * Postgres indexes "follow-up" as three tokens in a row ("follow-up",
 * "follow", "up"), so a token starting like the word comes right before it. A
 * stop word can't ask for that, so it is read with the words up to the next
 * one that isn't (and any typed hyphenated on to those) as one hyphenated
 * word, whole ("on-call", "up-to-date"), which Postgres splits the same way.
 * A number after a hyphen is one token, with the hyphen as its sign
 * ("covid-19" → "covid", "-19").
 */
const tsHyphenated = (
  { words, prefix, hyphens = [] }: SearchTerm,
  at: number,
): { lexemes: string[]; next: number } | null => {
  const last = words.length - 1;
  const word = words[at]!;
  if (isNumber(word)) return { lexemes: [tsLexeme(`-${word}`, prefix && at === last)], next: at + 1 };
  if (!TS_STOP_WORDS.has(word)) {
    const start = tsLexeme(compoundStart(word), true);
    return { lexemes: [start, tsLexeme(word, prefix && at === last)], next: at + 1 };
  }
  let end = at;
  while (end <= last && TS_STOP_WORDS.has(words[end]!)) end++;
  if (end > last || isNumber(words[end]!)) return null;
  while (hyphens.includes(end + 1) && !isNumber(words[end + 1]!)) end++;
  const lexemes = [tsLexeme(words.slice(at, end + 1).join("-"), prefix && end === last)];
  // Stop words that end it take places the split doesn't count; on their own they do.
  let tail = end;
  while (TS_STOP_WORDS.has(words[tail]!)) tail--;
  lexemes.push(...words.slice(tail + 1, end + 1).map((w) => tsLexeme(w)));
  return { lexemes, next: end + 1 };
};

/** The sets of `size` items, in the items' order. */
const combinations = (items: number[], size: number): number[][] =>
  size === 0
    ? [[]]
    : items.flatMap((item, i) =>
        combinations(items.slice(i + 1), size - 1).map((others) => [item, ...others]),
      );

/** A phrase with these words read as hyphenated, where they can be. */
const tsSpelling = (term: SearchTerm, hyphenated: number[]) => {
  const lexemes: string[] = [];
  for (let i = 0; i < term.words.length;) {
    const read = hyphenated.includes(i) ? tsHyphenated(term, i) : null;
    lexemes.push(
      ...(read?.lexemes ?? [tsLexeme(term.words[i]!, term.prefix && i === term.words.length - 1)]),
    );
    i = read?.next ?? i + 1;
  }
  return `(${lexemes.join(" <-> ")})`;
};

/**
 * A phrase's spellings, likeliest first: plain, with all the typed hyphens,
 * then with ever larger sets of words read as hyphenated, the typed ones
 * leading. The first word needs none: what comes before it isn't part of the
 * phrase.
 */
const tsSpellings = (term: SearchTerm): string[] => {
  const { words, hyphens = [] } = term;
  const all = words.map((_, i) => i).filter((i) => i > 0 && tsHyphenated(term, i));
  // A typed run's extra token is before its first word; a number's sign is its own.
  const typed = all.filter((i) =>
    hyphens.includes(i) ? isNumber(words[i]!) : hyphens.includes(i + 1) && !isNumber(words[i + 1]!),
  );
  // No more words than spellings could use, which also bounds the combinations.
  const order = [...typed, ...all.filter((i) => !typed.includes(i))].slice(0, MAX_SPELLINGS);
  const sets = [[], typed, ...order.flatMap((_, i) => combinations(order, i + 1))];
  return [...new Set(sets.map((set) => tsSpelling(term, set)))].slice(0, MAX_SPELLINGS);
};

const tsTerm = (term: SearchTerm) => {
  if (term.words.length > 1) return `(${tsSpellings(term).join(" | ")})`;
  if (!term.prefix) return tsLexeme(term.words[0]!);
  const forms = prefixForms(term.words[0]!).map((form) => tsLexeme(form, true));
  return forms.length === 1 ? forms[0]! : `(${forms.join(" | ")})`;
};

/**
 * The text for `to_tsquery('english', …)` (over the same `unaccent` as the
 * indexed text), or null for an empty search. Pass it as a bound parameter.
 */
export const toTsQuery = (parsed: ParsedSearch): string | null => {
  if (isEmptySearch(parsed)) return null;
  const parts = parsed.include.map(tsTerm);
  for (const term of parsed.exclude) parts.push(`!${tsTerm({ ...term, prefix: false })}`);
  return parts.join(" & ");
};
