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
/** Letters of a word that the hyphenated token holding it must start with. */
const COMPOUND_PREFIX = 4;

const isNumber = (word: string) => /^\p{Nd}+$/u.test(word);

/**
 * A word where the indexed text may have a hyphen. Postgres indexes
 * "follow-up" as three tokens in a row ("follow-up", "follow", "up"), so a
 * token starting like the word comes right before it. Only the first letters
 * are asked for, because the parts are stemmed and the whole isn't
 * ("dizzy-spell" holds "dizzi"), and never a final "y", which stems to "i". A
 * stop word as the first part ("on-call") is dropped with its token, leaving
 * a gap that any one word fills. A number after a hyphen is one token
 * instead, with the hyphen as its sign ("covid-19" → "covid", "-19").
 */
const tsHyphenated = (word: string, prefix: boolean) => {
  if (isNumber(word)) return tsLexeme(`-${word}`, prefix);
  const start = [...word].slice(0, COMPOUND_PREFIX).join("").replace(/(.)y$/u, "$1");
  return `${tsLexeme(start, true)} <-> ${tsLexeme(word, prefix)}`;
};

/** The sets of `size` items, in the items' order. */
const combinations = (items: number[], size: number): number[][] =>
  size === 0
    ? [[]]
    : items.flatMap((item, i) =>
        combinations(items.slice(i + 1), size - 1).map((others) => [item, ...others]),
      );

/**
 * The sets of a phrase's words to read as hyphenated (see `tsHyphenated`),
 * likeliest first: none, all the typed ones, then ever larger sets, the typed
 * ones leading. The first word needs none: what comes before it isn't part of
 * the phrase.
 */
const hyphenations = ({ words, hyphens = [] }: SearchTerm): number[][] => {
  const all = words.map((_, i) => i).slice(1);
  // A typed run's extra token is before its first word; a number's sign is its own.
  const typed = all.filter((i) =>
    hyphens.includes(i) ? isNumber(words[i]!) : hyphens.includes(i + 1) && !isNumber(words[i + 1]!),
  );
  // No more words than spellings could use, which also bounds the combinations.
  const order = [...typed, ...all.filter((i) => !typed.includes(i))].slice(0, MAX_SPELLINGS);
  const sets = [[], typed, ...order.flatMap((_, i) => combinations(order, i + 1))];
  const distinct = new Map(sets.map((set) => [[...set].sort((a, b) => a - b).join(), set]));
  return [...distinct.values()].slice(0, MAX_SPELLINGS);
};

const tsTerm = (term: SearchTerm) => {
  if (term.words.length > 1) {
    const last = term.words.length - 1;
    const spellings = hyphenations(term).map((hyphenated) => {
      const lexemes = term.words.map((word, i) =>
        (hyphenated.includes(i) ? tsHyphenated : tsLexeme)(word, term.prefix && i === last),
      );
      return `(${lexemes.join(" <-> ")})`;
    });
    return `(${spellings.join(" | ")})`;
  }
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
