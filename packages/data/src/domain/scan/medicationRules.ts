import type { MedicationForm } from "../../db/schema/medications/medication";
import type { ScanLine } from "./scanText";
import type { ScanLanguage, ScanWords } from "./words";

import { FORM_WORDS, STRENGTH_UNITS, UNIT_TEXT, wordsIn } from "../medications/medicationWords";
import { foldSearchText } from "../search/search";
import { directionsWordsOf } from "./directionsWords";
import { isRelease, isSaltOrSpelledRelease } from "./drugMatch";
import { lettersApart } from "./gatherLines";
import { isInText } from "./provenance";
import { edgeOf, FILL_FIRST, isNumber, isUnit, scanTokens } from "./scanText";
import { ALL_WORDS, any, SCAN_LANGUAGES, wordsFor } from "./words";

// A pharmacy label's lines sorted into fields by plain rules, English and
// Spanish. A field that can't be told is left out, and one said two ways is
// unsure: nothing here corrects or guesses.

/** One field's answer: a value, nothing, or `unsure` when the label gives more than one. */
/** `doubt`: filled as read, but maybe not right: a row cut at its start, a word cut short, an end that needs more. */
/** `cut`: the doubt is a row cut at its start or end, which turning the label cures. */
/** `beats`: the label says it over another count: refills "left", beside a plain count of them. */
/** `edge`: the value was read off the edge of view (`offEdge`): a mark of its own, which changes nothing else. */
type Answer = {
  value?: string;
  unsure?: true;
  doubt?: true;
  cut?: true;
  guess?: true;
  edge?: true;
  asks?: true;
  beats?: true;
};

type Found = { text: string; at: number; end: number };

/**
 * `lines`: every run's rows, which no other field may take. `own`: the rows of the run that is the answer, and of
 * each other run that says the same (a label printed twice).
 */
type Directions = { answer: Answer; lines: ReadonlySet<ScanLine>; own: readonly (readonly ScanLine[])[] };

type Row = Pick<ScanLine, "text" | "box" | "held">;

type NamePart = {
  text: string;
  /** More of the name stands there than could be told. */
  cut: boolean;
  /** A release left out of it that may be its own, or may be a doctor's title or the end of a person's name. */
  loose: boolean;
};

export type LabelLists = {
  /** The listed name the words are, or null (`matchDrug`). */
  matchName: (text: string) => string | null;
  /** Listed names near the words (`nearestDrugs`). */
  nearestNames: (text: string) => string[];
  /** The one listed name the words clearly are, a letter or two off, or null (`nearDrug`). Fill first only. */
  nearName?: (text: string) => string | null;
};

export type LabelField =
  | "name"
  | "nameRead"
  | "strength"
  | "form"
  | "directions"
  | "quantity"
  | "refillsLeft"
  | "rxNumber"
  | "lastFilledOn"
  | "prescriberName"
  | "pharmacyName";

/**
 * The rules, made for the words handed in (`words/`): one set by shape, and what a label is read by is those
 * languages' words alone. `labelRules` keeps a set per choice of languages.
 */
const rulesOf = (W: ScanWords) => {
  /** The plain words directions are made of, in these languages. */
  const DIRECTIONS_WORDS = directionsWordsOf(W);

  /** The one value among those found; two different ones can't be told apart. */
  const only = (found: readonly (string | undefined)[]): Answer => {
    const byWords = new Map(found.flatMap((v) => (v ? [[scanTokens(v).join(" "), v]] : [])));
    return byWords.size > 1 ? { unsure: true } : { value: [...byWords.values()][0] };
  };

  // ---------------------------------------------------------------------------
  // The words that name a field
  // ---------------------------------------------------------------------------

  const VERB = new RegExp(`^\\W*(?:${any(W.directionsHead)}\\s*[:.-]\\s*)?${any(W.verbs)}\\b`, "i");
  /** A verb with its dose after other words: a camera ran two rows together, or read something before them. */
  const VERB_WITHIN = new RegExp(`\\b${any(W.verbs)}\\s+(?:\\d|${any(W.doseCounts)})\\b`, "i");
  /** "USE BY 12/2027", "TAKE 1 HOUR BEFORE MEALS": a verb, but no dose. */
  const NOT_A_DOSE = new RegExp(`^\\W*\\w+\\s+${any(W.useBy)}\\b\\W*(?:\\d|$)`, "i");
  /** How much or how often: what a sticker's "TAKE WITH FOOD" lacks. */
  const SAYS_DOSE = new RegExp(
    `\\b(?:\\d+(?:\\.\\d+)?|${any(W.doseCounts)})\\b(?!\\s*${any(W.clockSpans)}\\b)|\\b${any(W.often)}\\b`,
    "i",
  );

  const GENERIC_FOR = `\\b${any(W.genericWord)}\\.?\\s+${any(W.genericFor)}`;
  const OTHER_NAME = new RegExp(
    `${GENERIC_FOR}\\b.*|\\b${any(W.compareTo)}\\b.*|\\b${any(W.brand)}(?:\\s+${any(W.nameWord)})?\\s*:.*`,
    "i",
  );
  const OTHER_NAME_ENDS = new RegExp(`${GENERIC_FOR}\\W*$`, "i");

  /** The lines without the brand after "generic for", on its own line or the next: it isn't this medicine. */
  const withoutOtherNames = (lines: readonly string[]) =>
    lines.map((line, i) =>
      OTHER_NAME_ENDS.test(lines[i - 1] ?? "") ? "" : line.replace(OTHER_NAME, "").trim(),
    );

  const QUANTITY = new RegExp(
    `\\b${any(W.quantity)}\\b(?:\\s+${any(W.quantityDone)})?[\\s.:#]*(\\d+(?:[.,]\\d+)?)?(?![\\d/])`,
    "i",
  );
  /** The prescription number's heading: "Rx" is no language's, its word spelled out is. */
  const RX_WORD = `(?:rx|${any(W.prescription)})`;
  const RX_LABEL = `\\b${RX_WORD}\\s*${any(W.numberWord)}?[\\s.:#°º]*`;
  // Letters and a hyphen before it are its own ("OP-7735102"), as a pharmacy inside a hospital prints them.
  const RX_NUMBER = "(?:[a-z]{1,3}-)?[a-z]?\\d[\\d-]{2,}\\d";
  const RX = new RegExp(`${RX_LABEL}(${RX_NUMBER})?(?![\\d/])`, "i");
  /** The heading starts its row: what stands right after it is its number, though in a phone's shape. */
  const RX_FIRST = new RegExp(`^\\W*${RX_LABEL}\\d`, "i");
  /** The heading alone on its row, and saying "number": what stands under it is its number. */
  const RX_HEAD_ALONE = new RegExp(`^\\W*${RX_WORD}\\s*(?:${any(W.numberWord)}|#)[\\s.:#°º]*$`, "i");
  const PHONE = /(?<!\d)(?:\(?\d{3}\)?[\s.-]*)?\d{3}[-.\s]\d{4}(?!\d)/;
  /** A phone's number with its area code. */
  const PHONE_WHOLE = /^(?:1-)?\d{3}-\d{3}-\d{4}$/;
  const PHONE_ONLY = /^(?:1-)?(?:\d{3}-)?\d{3}-\d{4}$/;
  /** A number whose zeros were read as the letter O ("3O", "1OO"), in digits, letter for letter. */
  const zeroed = (text: string) =>
    text.replace(/(?<![\p{L}\d])\d[\do]*(?![\p{L}\d])/giu, (number) => number.replace(/o/gi, "0"));
  const REFILL_WORD = any(W.refill);
  // A printed 0 is often read as the letter O: a zero when it stands alone right at the refill word ("REFILL: O",
  // "O REFILLS" with no word before it), beside the English word only, and after it only at the row's end or before
  // a word a count takes ("O Refills", "O BEFORE"): Spanish's "o" is a word, and a name may start with one.
  const O_AFTER = `(?<=${any(W.refillSpelled)}\\W{0,3}(?:${any(W.refillLeft)}\\W{0,3})?)o\\b(?=\\W*$|\\s+${any(W.refillAfterO)}\\b)`;
  const O_BEFORE = `(?<![a-z\\u00c0-\\u024f]\\W*)o(?=\\s+${any(W.refillSpelled)}\\b)`;
  const REFILLS_AFTER = new RegExp(
    `\\b${REFILL_WORD}\\b(?:(?!\\b${any(W.refillNot)}\\b)[^\\d])*?(\\d{1,2}|${any(W.refillNone)}|${O_AFTER})(?!\\s*${any(W.refillOf)}\\b)(?![\\d/-])`,
    "i",
  );
  /** "2 OF 5 REFILLS": the first of the two is what is left. */
  const N_OF = `\\d\\s+${any(W.refillOf)}\\s+`;
  const OF_M = `(?:\\s+${any(W.refillOf)}\\s+\\d{1,2})?`;
  const REFILLS_BEFORE = new RegExp(
    `(?<![\\d/-]|${N_OF})\\b(\\d{1,2}|${any(W.refillNoneBefore)}|${O_BEFORE})${OF_M}\\s+(?:${any(W.refillMore)}\\s+)?${REFILL_WORD}\\b`,
    "i",
  );
  /** A quantity's heading with its number, a zero of it read as an O apart from it too ("QTY: 3 O"). */
  const ITS_QUANTITY = new RegExp(
    `\\b${any(W.quantity)}\\b(?:\\s+(?:${any(W.quantityDone)}|${any(W.refillLeft)}))?[\\s.:#]*(?:\\d\\s+O{1,2}\\b|\\d[\\d.,/]*[a-z]*)?`,
    "gi",
  );
  /** The days supply's word, cut or misread too ("SUPP", "SUPPIY", "SPLY"), or its letters alone ("DS"). */
  const SUPPLY = "(?:de\\s+)?(?:su[a-z]{1,12}|spl?y|tratamiento|terapia|therapy|d/?s)";
  /** Behind a span of time, its supply or what is left of it ("DAYS LEFT: 7"). */
  const SPAN_OF = `(?:${[SUPPLY, ...(W.refillLeft.length ? [any(W.refillLeft)] : [])].join("|")})`;
  const OF_OTHERS = `(?:${any(W.countedAlone)}|${any(W.howLongSpans)}|${any(W.quantity)}|${SUPPLY})\\b`;
  const SPAN = `${any(W.howLongSpans)}(?:['’]s)?`;
  /** A number of things or of time ("30 TABLETS", "24 HOURS", "9 AM"), and one behind its heading ("DAYS SUPPLY: 7", "TABS: 10"). */
  const NOT_REFILLS = new RegExp(
    `(?<![\\d/-])\\b\\d+\\s*(?:${any(W.countedAlone)}|${any(W.counted)}|${SPAN}(?:\\s+${SUPPLY})?|d/?s|[ap]\\.?m)\\b|` +
      `\\b(?:${SPAN}(?:\\s+${SPAN_OF})?|${SUPPLY})\\b[\\s.:;#=-]*\\d+|\\b${any(W.countedAlone)}\\s*:\\s*\\d+`,
    "gi",
  );
  /** The refills' heading with the number right after it, a few words of its own between ("REFILLS ALLOWED: 3"). */
  const REFILLS_HEAD = new RegExp(
    `\\b(?:${REFILL_WORD}|${any(W.refillLeft)})(?:\\(s\\))?(?:[\\s(]+(?!${OF_OTHERS})[a-z\\u00c0-\\u024f]+){0,4}([\\s.,:;*#=()-]+)(\\d{1,2})(?![\\d/-])`,
    "gi",
  );
  /** A count right before the refills' word. An Rx number, a date or an NDC is none. */
  const COUNT_BEFORE = new RegExp(
    `(?:(?<![\\d/-])\\b\\d{1,2}|\\b${any(W.refillNoneBefore)})\\s+(?:${any(W.refillMore)}\\s+)?$`,
    "i",
  );
  const THINGS_NEXT = new RegExp(`^\\s*(?:${any(W.countedAlone)}|${any(W.counted)})\\b`, "i");
  const SPAN_NEXT = new RegExp(`^\\s*${SPAN}\\b(\\s+${SPAN_OF}\\b)?`, "i");
  /** The days supply's own number, or its colon: never an hour, a phone, or another count. */
  const SUPPLY_COUNT = new RegExp(
    `^\\W*\\d{1,3}(?![\\d/-]|\\W{0,2}\\d{3})(?!\\s*(?:${SPAN}|${any(W.countedAlone)}|[ap]\\.?m|${REFILL_WORD})\\b)|^\\s*[.;]?\\s*[:;=]`,
    "i",
  );
  /**
   * Where the refills' own numbers end in a row. Before "DAYS SUPPLY" a number is the refills' where the supply has
   * its own ("REFILLS 3 DAYS SUPPLY 7"). `loose`: it may be either's, where only the refills' colon says so ("REFILLS: 3
   * DAYS SUPPLY"), or a count stands before them too ("5 REFILLS 3 DAYS SUPPLY: 7").
   */
  const refillsOwn = (text: string) =>
    [...text.matchAll(REFILLS_HEAD)].flatMap((match) => {
      const end = match.index + match[0].length;
      const rest = text.slice(end);
      const counted = COUNT_BEFORE.test(text.slice(0, match.index));
      const span = SPAN_NEXT.exec(rest);
      const colon = /[:;#=]/.test(match[1]!);
      // "REFILL WHEN 7 PILLS REMAINING" counts pills, "REFILLS: 3 TABLETS" refills.
      const things = THINGS_NEXT.test(rest) && (counted || (!colon && /\s\p{L}/u.test(match[0])));
      if (!span) return things ? [] : [{ end, loose: false }];
      if (SUPPLY_COUNT.test(rest.slice(span[0].length))) return [{ end, loose: counted && !colon }];
      return !counted && span[1] && colon ? [{ end, loose: true }] : [];
    });
  /** The refills' word with one more of its count, no sentence's ("REFILLS AUTH 2", never "REFILL EVERY 7"). */
  const COUNT_WORD =
    /^\S+[\s(]+(?:aut\p{L}*|allow\p{L}*|avail\p{L}*|rem\p{L}*|left|rest\p{L}*|disp\p{L}*)\P{L}+$/iu;
  /**
   * The numbers right after the refills' word that were taken for a count of things or of time, and may yet be the
   * refills': few enough, and no supply's word behind them ("REFILLS: 2 DAY SVPPLY 7", "5 REFILLS: 2 UNIT 5").
   */
  const refillsPassed = (text: string) => {
    const own = new Set(refillsOwn(text).map(({ end }) => end));
    return [...text.matchAll(REFILLS_HEAD)].flatMap((match) => {
      const end = match.index + match[0].length;
      const beside = /[:;#=]/.test(match[1]!) || !/\s\p{L}/u.test(match[0]) || COUNT_WORD.test(match[0]);
      const supply = COUNT_BEFORE.test(text.slice(0, match.index)) && SPAN_NEXT.exec(text.slice(end))?.[1];
      return !own.has(end) && beside && !supply && Number(match[2]) <= MOST_REFILLS ? [Number(match[2])] : [];
    });
  };
  const putOut = (text: string, other: RegExp) => text.replace(other, (said) => "|".repeat(said.length));
  /** A row with its quantity and dates put out, letter for letter, and a zero in a number read as the letter O. */
  const noQuantity = (line: string) => putOut(putOut(zeroed(line), ITS_QUANTITY), DATE);
  /**
   * A row as its refills are read: every number of another label's put out, so that a number is only ever its own
   * label's ("2 REFILLS QTY: 30").
   */
  const ofRefills = (line: string) => {
    const text = noQuantity(line);
    const ends = [0, ...refillsOwn(text).map(({ end }) => end), text.length];
    return ends
      .slice(1)
      .map((end, i) => putOut(text.slice(ends[i], end), NOT_REFILLS))
      .join("");
  };
  /** What is left now, beside what was allowed ("REFILLS: 5 REMAINING: 2"). */
  const REFILLS_LEFT = new RegExp(
    `\\b${REFILL_WORD}\\b.*?\\b${any(W.refillLeft)}\\b\\W{0,3}(\\d{1,2})(?![\\d/-])`,
    "i",
  );
  /** The same said after its number ("REFILLS 5 / 2 LEFT"). */
  const REFILLS_LEFT_AFTER = new RegExp(
    `\\b${REFILL_WORD}\\b.*(?<![\\d/-]|${N_OF})\\b(\\d{1,2})${OF_M}\\s+${any(W.refillLeft)}\\b(?!\\W*\\d)`,
    "i",
  );
  const SAYS_LEFT = new RegExp(`\\b${any(W.refillLeft)}\\b`, "i");
  const SAYS_ALLOWED = new RegExp(`(?<!\\p{L})${any(W.refillAllowed)}(?!\\p{L})`, "iu");
  /** What is left alone on its row, the refills' word on another or out of view ("REMAINING: 2"). */
  const LEFT_ALONE = new RegExp(`^\\W*${any(W.refillLeft)}\\W*\\d{1,2}\\W*$`, "i");
  const HAS_REFILL = new RegExp(`\\b${REFILL_WORD}\\b`, "i");
  /** A sentence about running out, or a limit in time ("CALL WHEN 1 REFILL IS LEFT", "NO REFILLS LEFT AFTER"): no count. */
  const LEFT_SENTENCE = new RegExp(`\\b${any(W.refillLeftIf)}\\b`, "i");
  /** "Left" as a heading whose number isn't read yet ("REFILLS: 5 LEFT:"): the number before it is another's. */
  const LEFT_UNREAD = new RegExp(`\\b${any(W.refillLeft)}\\s*[:;=][\\s.:;=]*$`, "i");
  /**
   * What a row says of the refills left: `count` where its number (`count`, as `refillsIn` read it) is theirs, `open`
   * where it says "left" and its number isn't read.
   */
  const leftIn = (line: string, count: string | undefined): "count" | "open" | undefined => {
    const text = noQuantity(line);
    if (LEFT_ALONE.test(text)) return "open";
    if (!SAYS_LEFT.test(text) || !HAS_REFILL.test(text) || LEFT_SENTENCE.test(text)) return undefined;
    if (count === undefined) return REFILLS_ALONE.exec(text) ? "open" : undefined;
    return LEFT_UNREAD.test(text) && /\d/.test(text) ? "open" : "count";
  };
  /** Where a row says its count of refills. "No" right before the word is the count, whatever follows it. */
  const refillsMatch = (line: string) => {
    const text = ofRefills(line);
    const before = REFILLS_BEFORE.exec(text);
    if (before && !/^\d/.test(before[1]!)) return before;
    const left = W.refillLeft.length ? (REFILLS_LEFT_AFTER.exec(text) ?? REFILLS_LEFT.exec(text)) : null;
    return left ?? REFILLS_AFTER.exec(text) ?? before;
  };
  /** The count a row says of refills, as printed. */
  const refillsSaid = (line: string) => refillsMatch(line)?.[1];
  const TO_LAST_REFILL = new RegExp(`^.*\\b${REFILL_WORD}\\b`, "i");
  /** "2 OF 5 REFILLS", where no word says the two are left: they may be the ones used. */
  const N_OF_M = new RegExp(`${N_OF}\\d{1,2}\\s+(?:${any(W.refillMore)}\\s+)?${REFILL_WORD}\\b`, "i");
  /**
   * Whether a row's count is only near the refills' word: another number stood between the two and was put out
   * ("REFILLS: 2 DAY SVPPLY 7", "REFILLS OPEN 7 DAYS 8AM-9PM"), or nothing says which of two it is.
   */
  const refillsFar = (line: string) => {
    const text = ofRefills(line);
    if (N_OF_M.test(text) && !SAYS_LEFT.test(text)) return true;
    const said = refillsMatch(line);
    if (!said) return false;
    const count = /^\d/.test(said[1]!) ? Number(said[1]) : 0;
    if (refillsPassed(noQuantity(line)).some((passed) => passed !== count)) return true;
    if (!/^\d/.test(said[1]!) || REFILLS_BEFORE.exec(text)?.[1] === said[1]) return false;
    return said[0].replace(TO_LAST_REFILL, "").includes("|");
  };
  /**
   * Whether one row says two counts that differ, what was allowed and what is left, or "NO REFILLS: 3"; or one that
   * may be the days supply.
   */
  const refillsTwice = (line: string) => {
    if (refillsFar(line) || refillsOwn(noQuantity(line)).some(({ loose }) => loose)) return true;
    const text = ofRefills(line);
    const [left, first] = [refillsSaid(line), REFILLS_AFTER.exec(text)?.[1]];
    if (!left || !first || !/^\d/.test(first)) return false;
    return Number(/^\d/.test(left) ? left : 0) !== Number(first);
  };
  const REFILLS_ALONE = new RegExp(
    `\\b${REFILL_WORD}\\b${W.refillLeft.length ? `(?:\\s+${any(W.refillLeft)})?` : ""}\\W*$()`,
    "i",
  );
  /** More refills than a prescription has: the number is another field's ("DAYS SUPPLY 30 REFILLS"). */
  const MOST_REFILLS = 12;

  const DATE = new RegExp(
    `(?<![\\d/-])\\d{1,2}[/-]\\d{1,2}[/-](?:\\d{4}|\\d{2})(?![\\d/-])|\\b${any(W.months)}[a-z]*\\.?\\s+\\d{1,2},?\\s+\\d{4}\\b`,
    "gi",
  );
  const HAS_DATE = new RegExp(DATE.source, "i");
  const FILLED = new RegExp(`\\b${any(W.filled)}\\b`, "i");
  const NOT_FILLED = new RegExp(`\\b${any(W.notFilled)}\\b`, "i");
  /** Another field said whole, its value too, or a heading that is no date's: nothing of it names the date after it. */
  const FIELD_DONE = new RegExp(
    [
      `${REFILL_WORD}(?:\\s+${any([...W.refillLeft, "allowed", "auth(?:orized)?"])})?\\W*\\d{1,2}(?!\\d)(?!\\s*(?:${SPAN}|${any(W.countedAlone)})\\b)`,
      `(?:\\d{1,2}|${any(W.refillNoneBefore)})\\s+${REFILL_WORD}(?:\\s+${any([...W.refillLeft, "allowed"])})?`,
      `${RX_WORD}\\s*${any(W.numberWord)}?[\\s.:#°º]*[a-z]{0,3}-?\\d[\\d-]{3,}`,
      `ndc\\W*\\d[\\d-]+`,
      `(?:${SPAN}\\s+)?${SUPPLY}\\W*\\d{1,3}`,
      `\\d{1,3}\\s*${SPAN}\\s+${SUPPLY}`,
      `${any(W.quantity)}[\\s.:#]*\\d[\\d.,]*\\s*${any(W.countedAlone)}?`,
      // A maker with a name of one word, no date's.
      `(?:mfr|mfg|made\\s+in)\\W+(?!${any([...W.fillHead, ...W.notFilled])}(?!\\p{L}))\\p{L}+`,
      `${REFILL_WORD}|${RX_WORD}\\s*#|${any(W.quantity)}`,
    ]
      .map((one) => `(?<![\\p{L}\\d/-])(?:${one})(?![\\p{L}\\d])`)
      .join("|"),
    "giu",
  );
  const FILL_HEAD = new RegExp(`^${any(W.fillHead)}$`, "iu");
  /** A word only the fill date has: "date" alone may head any. */
  const FILLS = new RegExp(`(?<!\\p{L})${any(W.fills)}(?!\\p{L})`, "iu");
  const HAS_REFILLS = new RegExp(`\\b${REFILL_WORD}\\b`, "i");
  /** What a date's label says of the date: its words, without the other fields said whole before them. */
  const dateLabel = (said: string) => said.replace(FIELD_DONE, " ").match(/\p{L}+/gu) ?? [];
  /**
   * Whether a label names the fill date: by every word of it, for one more may make it another's ("DISCARD 1 YEAR AFTER
   * DATE FILLED", "NEXT FILL"), and no list holds all of those.
   */
  const namesFill = (said: string) => {
    const label = dateLabel(said);
    if (!label.length || !label.every((word) => FILL_HEAD.test(word))) return false;
    // "Date" by itself, and beside a word of refills not even that ("REFILL DATE").
    return (
      FILLS.test(label.join(" ")) || (label.length === 1 && FILLED.test(label[0]) && !HAS_REFILLS.test(said))
    );
  };

  const OTHER_DATE = new RegExp(`(?<!\\p{L})${any([...W.notFilled, ...W.otherDate])}(?!\\p{L})`, "iu");
  const BARE_REFILL = new RegExp(`^\\W*${REFILL_WORD}\\W*$`, "i");
  /** Whether a label names another date than the fill's ("NEXT FILL", "DISCARD 1 YEAR AFTER FILL", "REFILL DATE"). */
  const namesOther = (said: string) =>
    OTHER_DATE.test(said.replace(FIELD_DONE, (done) => (BARE_REFILL.test(done) ? done : " ")));

  const PRESCRIBER_WORDS = W.prescriberWords;
  const PHARMACY_WORDS = [...W.shopWords, ...W.pharmacistWords];
  const PRESCRIBER = new RegExp(
    `^\\W*(?:${any(W.prescriberHead)}\\s*[:.-]?\\s*|(?:${any(W.doctorLetters)}|${any(W.doctorTitle)})\\s*:\\s*|(?=${any(W.doctorTitle)}\\b))(.*)$`,
    "i",
  );
  /** In capitals: "Swallow whole. Do" names no D.O. */
  const CREDENTIAL = new RegExp(`,?\\s*\\b${any(W.credentials)}\\b\\.?\\s*$`);
  /** A heading before a name, whatever its word: "PRSCBR: A. PLACEHOLDER, MD". Never part of the name. */
  const HEADING = /^\W*\p{L}[\p{L}.]*\s*:\s*/u;
  /** A shop's own word (`shopWords`): never the person behind its counter. */
  const SHOP_WORD = any(W.shopWords);
  // A mail pharmacy's name says no such word: "… SCRIPTS BY MAIL", "… SCRIPTS" ending its row after its own name.
  const PHARMACY = new RegExp(`\\b${SHOP_WORD}\\b|\\p{L}\\s+${any(W.mailShop)}\\W*$`, "iu");
  /** "The" opening a shop's own name, which ends in its word ("THE BRASS EXAMPLE APOTHECARY"): no sentence's. */
  const NAMED_THE = new RegExp(
    `^\\W*${any(W.shopThe)}\\s+(?=(?:[\\p{L}'’&.-]+\\s+){1,4}${SHOP_WORD}\\W*$)`,
    "iu",
  );
  /** Words of a sentence, so the line isn't a name: "CALL YOUR PHARMACY FOR REFILLS". */
  const SENTENCE = new RegExp(`\\b${any(W.sentence)}\\b`, "i");

  /** What else a label says: directions stop at it. */
  const OTHER_LINE = new RegExp(`\\b(?:${any(W.otherField)}|rx|ndc)\\b`, "i");

  /**
   * A sentence that holds a dose ("DO NOT TAKE IF PULSE IS BELOW 60") is the directions' own, unlike a warning
   * ("DO NOT DRIVE"): where directions look for another field's words, its "do not" isn't one.
   */
  const HOLD = any(W.hold);
  // "DO NOT USE AFTER 12/2027" is a discard line, another field's.
  const NO_DATE = `(?!\\s+(?:${any(W.holdDate)}|\\d))`;
  const HOLDS = new RegExp(`\\b${HOLD}(?![\\p{L}\\p{N}])${NO_DATE}`, "giu");
  const HOLDS_FIRST = new RegExp(`^\\W*${HOLD}(?![\\p{L}\\p{N}])`, "iu");
  const unheld = (text: string) => text.replace(HOLDS, (hold) => " ".repeat(hold.length));
  const isOther = (text: string) => OTHER_LINE.test(unheld(text));

  const words = (text: string) => foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

  /** A word that names who prescribed or filled it, or is a misreading of one. */
  const namesPeople = (word: string) =>
    [...PRESCRIBER_WORDS, ...PHARMACY_WORDS].some((known) => {
      // Only a longer word is told by most of its letters: "drugs" is a slip from "drops".
      const slips = known.length >= 9 ? 3 : known.length >= 7 ? 2 : 0;
      return word === known || (slips > 0 && lettersApart(word, known, slips) <= slips);
    });

  const ROW_WORDS = new Set([...W.rowWords, "rx", "ndc"]);
  /**
   * Whether a label's rows start, or end, with the word, whole. A start: a field's word, a plain word of directions, a
   * listed medicine. An end: those, a form, a unit, a salt or release, a date with its whole year (a cut one has two
   * digits of it, or three). Never another number, which the edge of view cuts into another number, nor a word so
   * short that a piece of another is one ("ON", "TAB").
   */
  const knowsLabelWord = (
    word: string,
    at: "start" | "end",
    matchName: LabelLists["matchName"],
    beside = "",
  ) => {
    // A narrow label wraps: the row under a word broken with a hyphen, or a unit under a number, starts where it is printed.
    if (at === "start" && /\p{L}{2,}-$/u.test(beside.trim()) && /^\p{L}{2,}$/u.test(word)) return true;
    if (at === "start" && /(?:^|\s)\d+(?:[.,]\d+)?$/.test(beside.trim()) && UNIT_FIRST.test(word))
      return true;
    const below = beside;
    if (at === "end" && /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(word)) return true;
    // A narrow label wraps: a word broken with a hyphen goes on under it, and a number's unit can stand there.
    if (at === "end" && /^\p{L}{2,}-$/u.test(word)) return /^\p{L}{2}/u.test(below.trim());
    if (at === "end" && /^\d+(?:[.,]\d+)?$/.test(word) && UNIT_FIRST.test(below.trim())) return true;
    const [said = "", ...more] = words(word);
    if (more.length || /\d/.test(said)) return false;
    if (said.length < 4)
      return at === "start"
        ? ["rx", ...W.shortStarts].includes(said)
        : (said.length > 1 && isUnit(said)) || W.shortEnds.includes(said);
    const known =
      ROW_WORDS.has(said) ||
      DIRECTIONS_WORDS.has(said) ||
      [...PRESCRIBER_WORDS, ...PHARMACY_WORDS].includes(said) ||
      matchName(said) !== null;
    return known || (at === "end" && (formOf(said) !== undefined || isSaltOrSpelledRelease(said)));
  };

  // ---------------------------------------------------------------------------
  // Strength and form
  // ---------------------------------------------------------------------------

  const AMOUNT = `(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?`;
  const UNIT = `(?:${STRENGTH_UNITS})(?![\\p{L}\\p{N}])`;
  // A unit that starts a row under its number, but none that is the end of another: "G" may be "MG" with its M unread.
  const WHOLE_UNITS = STRENGTH_UNITS.split("|").filter(
    (unit, _, all) => !all.some((other) => other !== unit && other.replace("?", "").endsWith(unit)),
  );
  const UNIT_FIRST = new RegExp(`^(?:${WHOLE_UNITS.join("|")})(?![\\p{L}\\p{N}])`, "iu");
  const AMOUNT_UNIT = `${AMOUNT}\\s*(?:${UNIT})?`;
  /** "10 mg", "5-325 MG", "250 MG/5 ML": whole, for a part of one is another strength. */
  const STRENGTH = new RegExp(
    `(?<![\\p{L}\\p{N}.,/-])${AMOUNT_UNIT}(?:\\s*[-/]\\s*(?:${AMOUNT}\\s*(?:hrs?|hours?)|${AMOUNT_UNIT}|ml|l|g|hrs?|hour|day)(?![\\p{L}\\p{N}]))*(?![\\p{L}\\p{N}])`,
    "giu",
  );
  const HAS_UNIT = new RegExp(`(?:${UNIT})`, "iu");
  /** More strength than was understood: "5 MG /", "10-". */
  const LEFT_OPEN = /^\s*[-/]/;

  const strengthAsWritten = (text: string) =>
    text
      .toLowerCase()
      // The Greek letter is the micro sign as many a page prints it.
      .replace(/\u03bc/g, "\u00b5")
      .replace(/\s*([-/])\s*/g, "$1")
      .replace(/(\d)\s*([a-zµ]+)/g, "$1 $2")
      .replace(/[a-zµ]+/g, (unit) => UNIT_TEXT[unit] ?? unit)
      .replace(/\s*%/g, "%");

  /** Whether some line's whole strength is this one: "5 mg" isn't what "5 mg-325 mg" says. */
  const saysStrength = (value: string, text: string) =>
    // A unit that starts the line under a number that ends one is that number's (`unwrapped`).
    [...text.split("\n"), ...text.replace(/(\d)[ \t]*\n[ \t]*(?=\p{L})/gu, "$1 ").split("\n")].some(
      (line) => {
        const found = strengthIn(line);
        return found !== null && found !== "open" && found.text === value;
      },
    );

  /** A strength and nothing else, as a reading writes it. */
  const asStrength = (value: string) => {
    const found = strengthIn(value);
    return found && found !== "open" && found.at === 0 && found.end === value.trim().length
      ? found.text
      : null;
  };

  /** The strength a line prints, or `open` when it holds one that isn't whole. */
  const strengthIn = (line: string): Found | "open" | null => {
    for (const match of line.matchAll(STRENGTH)) {
      if (!HAS_UNIT.test(match[0])) continue;
      const end = match.index + match[0].length;
      if (LEFT_OPEN.test(line.slice(end))) return "open";
      return { text: strengthAsWritten(match[0].trim()), at: match.index, end };
    }
    return null;
  };

  /**
   * What a label says a form by that a person typing wouldn't ("100 UNITS/ML PEN"), and each language's own words
   * for one. None of them is a word of the shared list (`FORM_WORDS`).
   */
  const LABEL_FORMS = W.forms;

  /** The form a printed word says ("TAB" is tablet). */
  const formOf = (word: string): MedicationForm | undefined => {
    const folded = foldSearchText(word);
    if (Object.hasOwn(LABEL_FORMS, folded)) return LABEL_FORMS[folded];
    return Object.hasOwn(FORM_WORDS, folded) ? FORM_WORDS[folded] : undefined;
  };
  /**
   * A capsule named by what fills it, read whole: "LIQUID GELS", "LIQUI-GELS", "SOFTGELS", "SOFT GEL", "GEL CAPS",
   * "LIQUID FILLED CAPSULES". Word by word these say a liquid, a cream, or two forms.
   */
  const FILLED_CAPSULE = new RegExp(`\\b${any(W.filledCapsule)}\\b`, "g");
  /**
   * How a medicine is given, which says its form over the liquid it is made as: "SOLUTION FOR INJECTION" is an
   * injection. Read off the form tables, so a word added there is one here: drops, an injection, an inhaler, a spray.
   */
  const givenBy = (word: string) => {
    const form = formOf(word);
    return form === "drops" || form === "injection" || form === "inhaler" || form === "spray";
  };
  /** By mouth: a liquid stays one beside the syringe it is measured with. */
  const BY_MOUTH = new RegExp(`^${any(W.byMouth)}$`);
  /**
   * The one form the words say; two say none ("TABLET FOR ORAL SUSPENSION"). The table of what stands beside what
   * (B-3785), each row a test in `medicationRules.test.ts`:
   * - a capsule named by its filling is a capsule (`FILLED_CAPSULE`); "GEL" alone is a cream, "GELS" alone none;
   * - a liquid's word gives way to how it is given (`givenBy`): drops, an injection, an inhaler, a spray; not
   *   where the row says by mouth, and never to a tablet, a capsule, a powder or a cream;
   * - a powder or a spray breathed in is an inhaler: "INHALATION POWDER", "INHALATION SPRAY".
   */
  const formIn = (text: string) => {
    const said = words(foldSearchText(text).replace(FILLED_CAPSULE, " capsule "));
    const forms = new Set(said.flatMap((word) => formOf(word) ?? []));
    if (forms.has("liquid") && said.some(givenBy) && !said.some((word) => BY_MOUTH.test(word)))
      forms.delete("liquid");
    if (forms.has("inhaler"))
      for (const carried of ["powder", "spray", "other"] as const) forms.delete(carried);
    return forms.size === 1 ? [...forms][0] : undefined;
  };

  /** A form's own name for a printed word. */
  const asForm = (value: string) => formIn(value) ?? null;

  /** Whether the text says a form in any of its words. */
  const saysForm = (form: string, text: string) => words(text).some((word) => formOf(word) === form);

  const FILL_WORD = new RegExp(`\\b${any(W.fillWord)}\\b`, "i");
  /** Whether the text says how many refills are left, in digits or as none. */
  const saysRefills = (value: string, text: string) =>
    text.split("\n").some((line, i, lines) => {
      const said = refillsSaid(line);
      if (said) return Number(value) === (/^\d/.test(said) ? Number(said) : 0);
      // Its own word may not be one of ours ("FILLS LEFT: 2"), but the number must stand with it.
      return (
        FILL_WORD.test(line) &&
        !HAS_DATE.test(line) &&
        scanTokens(`${line} ${REFILLS_ALONE.test(line) ? (lines[i + 1] ?? "") : ""}`).some(
          (word) => /^\d{1,2}$/.test(word) && Number(word) === Number(value),
        )
      );
    });

  // ---------------------------------------------------------------------------
  // Directions
  // ---------------------------------------------------------------------------

  /** Lines in the same column as `start`: one beside it on a row is another part of the label. */
  const inColumn = (start: ScanLine, line: ScanLine) => {
    if (!start.box || !line.box) return true;
    const over =
      Math.min(start.box.x + start.box.width, line.box.x + line.box.width) -
      Math.max(start.box.x, line.box.x);
    return over >= 0.3 * Math.min(start.box.width, line.box.width);
  };

  /** Directions that end here need another word: "… DAILY FOR", "CADA", "TAKE 1". */
  const NEEDS_MORE = new Set(W.needsMore);
  const needsMore = (text: string) => {
    const last = words(text).at(-1) ?? "";
    return NEEDS_MORE.has(last) || /^\d+$/.test(last);
  };

  /** Whether two lines are one row's. */
  const inRow = (a: ScanLine, b: ScanLine) =>
    !!a.box &&
    !!b.box &&
    Math.abs(a.box.y + a.box.height / 2 - b.box.y - b.box.height / 2) <
      0.7 * Math.max(a.box.height, b.box.height);

  /**
   * Whether `b` is the rest of the row `a` starts: on its row, and starting where `a` ends, a word's gap or two on.
   * A value far to the right on that row (a rail's "60" beside "… WITH FOOD AS") is another column's.
   */
  const restOf = (a: ScanLine, b: ScanLine) =>
    inRow(a, b) &&
    !!a.box &&
    !!b.box &&
    b.box.x - (a.box.x + a.box.width) <= 2 * Math.max(a.box.height, b.box.height);

  /** Whether two lines stand on top of each other, as no two printed ones can: parts of one the camera didn't join. */
  const onTop = (a: ScanLine, b: ScanLine) =>
    !!a.box &&
    !!b.box &&
    inColumn(a, b) &&
    Math.abs(a.box.y + a.box.height / 2 - b.box.y - b.box.height / 2) <
      0.5 * Math.min(a.box.height, b.box.height);

  /** Whether a line is only a part of its row, or one of two readings of it. */
  const isTorn = (line: ScanLine, lines: readonly ScanLine[]) =>
    !!line.part || lines.some((other) => other !== line && onTop(other, line));

  /** Whether `ours` says this word of another reading, maybe cut or misread by a letter or two; a salt or release exactly. */
  const explains = (ours: readonly string[], word: string) =>
    ours.includes(word) ||
    (!isRelease(word) &&
      !isSaltOrSpelledRelease(word) &&
      (!/^\p{L}{3,}$/u.test(word) ||
        ours.some(
          (our) =>
            lettersApart(our, word, 1) <= 1 ||
            (word.length > 4 && (our.endsWith(word.slice(2)) || our.startsWith(word.slice(0, -2)))),
        )));
  /** Whether another part of this line's row says a word it doesn't: more of the name, maybe before it. */
  const mayLackName = (line: ScanLine, lines: readonly ScanLine[]) =>
    // A part by itself was cut by the edge of view, maybe at its start: "TOPROL XL 25 MG" after "Generic for".
    (!!line.part && !lines.some((other) => other !== line && onTop(other, line))) ||
    (isTorn(line, lines) &&
      (!strengthIn(line.text) ||
        lines.some(
          (other) =>
            other !== line &&
            inRow(other, line) &&
            !words(other.text).every((word) => formOf(word) || explains(words(line.text), word)),
        )));

  /** A word no directions are made of. */
  const isStrange = (word: string | undefined) =>
    word !== undefined && /^\p{L}{3,}$/u.test(word) && !DIRECTIONS_WORDS.has(word);

  /**
   * A medicine's own line, its name listed or not: "LISINOPRII 10 MG TABLET" misread is no part of the
   * directions above it, though most of its words are plain ones. More words after it ("… 25 MG BY MOUTH") are.
   */
  const isDrugLine = (line: string) => {
    const strength = strengthIn(line);
    if (!strength) return false;
    // The row under a name that wrapped starts with the strength: "10 MG TABLET". "5 ML" alone may be a dose.
    if (strength !== "open" && !/\p{L}/u.test(line.slice(0, strength.at))) {
      const after = words(line.slice(strength.end));
      return after.length > 0 && after.every((word) => formOf(word) || isRelease(word));
    }
    if (!isStrange(words(line)[0])) return false;
    return (
      strength === "open" || words(line.slice(strength.end)).every((word) => formOf(word) || isRelease(word))
    );
  };

  const CARRIES_ON = new RegExp(`^\\W*${any(W.carriesOn)}\\s+\\p{L}`, "iu");
  const TO_THE_READER = new RegExp(`\\b${any(W.toReader)}\\b`, "i");
  /** Whether directions end before this line: another field, a name, a phone, a date, or words that aren't plain. */
  const directionsEnd = (line: string, isName: (line: string) => boolean): boolean => {
    const said = words(line);
    // A number alone is another field's, its word not read.
    if (!/\p{L}/u.test(line) || isOther(line) || PHONE.test(line) || HAS_DATE.test(line)) return true;
    if (said.some(namesPeople) || isDrugLine(line)) return true;
    // When or how long, whatever its other words ("during a gout flare"): never a sentence to the reader.
    if (CARRIES_ON.test(line) && !TO_THE_READER.test(line)) return isName(line);
    const plain = said.filter((word) => /^\d+$/.test(word) || DIRECTIONS_WORDS.has(word)).length;
    return plain * 2 <= said.length || isName(line);
  };

  /** Whether a line starts directions: a verb of taking, with a dose to come ("USE BY 12/2027" has none). */
  const startsDirections = (line: string) => VERB.test(line) && !NOT_A_DOSE.test(line);

  /** Whether a line is another field's: a quantity, a number, a date, a phone, a warning, who prescribed or filled it. */
  const isOtherField = (line: string) =>
    !/\p{L}/u.test(line) ||
    OTHER_LINE.test(line) ||
    PHONE.test(line) ||
    HAS_DATE.test(line) ||
    words(line).some(namesPeople);

  /** Whether a strength stands right after a word that isn't directions': a medicine's line ran in. */
  const holdsDrug = (text: string) => {
    const strength = strengthIn(text);
    return strength !== null && (strength === "open" || isStrange(words(text.slice(0, strength.at)).at(-1)));
  };

  /** Whether a medicine's own line follows on the same line: a camera ran two rows together. */
  const endsInDrug = (line: string) =>
    [...line.matchAll(/(?<=\s)\p{L}{3,}/gu)].some(({ index }) => isDrugLine(line.slice(index)));

  /** Directions that ran into no other field. */
  const asDirections = (value: string) =>
    isOther(value) ||
    PHONE.test(value) ||
    HAS_DATE.test(value) ||
    words(value).some(namesPeople) ||
    holdsDrug(value)
      ? null
      : value;

  const DIRECTIONS_LABEL = new RegExp(`^\\W*${any(W.directionsHead)}\\s*[:.-]\\s*`, "i");

  /**
   * Whether the text has these directions whole: from a line's start to a line's end, with no more of them on the
   * next. A part of them is another dose: "TAKE 1 TABLET DAILY" isn't what "… DAILY / FOR 5 DAYS" says.
   */
  const saysDirections =
    (matchName: LabelLists["matchName"]) =>
    (value: string, text: string): boolean => {
      const said = scanTokens(value).join(" ");
      const lines = text.split("\n").filter((line) => line.trim());
      return lines.some((_, i) => {
        let run = "";
        for (let k = i; k < lines.length && run.length < said.length; k++) {
          const line = k === i ? lines[k]!.replace(DIRECTIONS_LABEL, "") : lines[k]!;
          run = `${run} ${scanTokens(line).join(" ")}`.trim();
          if (run === said)
            return k + 1 === lines.length || directionsEnd(lines[k + 1]!, isNameLine(matchName));
        }
        return false;
      });
    };

  const directionsIn = (lines: readonly ScanLine[], isName: (line: string) => boolean): Directions => {
    const used = new Set<ScanLine>();
    const runs: string[] = [];
    const rowsOf: { run: string; rows: readonly ScanLine[] }[] = [];
    const cut = new Set<string>();
    let ranIn = false;
    let torn = false;
    lines.forEach((start, i) => {
      if (used.has(start) || !VERB.test(start.text) || NOT_A_DOSE.test(start.text)) return;
      if (HOLDS_FIRST.test(start.text)) return;
      // The first line is held to the same rule, or "TAKE" before a garbled name would open directions.
      if (directionsEnd(start.text, isName)) return;
      const found = [start];
      const under = lines.slice(i + 1).filter((line) => inColumn(start, line));
      const end = under.findIndex((line) => directionsEnd(line.text, isName));
      found.push(...under.slice(0, end < 0 ? undefined : end));
      // A number alone is another field's, unless directions go on under it: "FOR" / "7" / "DAYS".
      const [last, after] = end < 0 ? [] : under.slice(end);
      const goesOn = !!last && !/\p{L}/u.test(last.text) && !!after && !directionsEnd(after.text, isName);
      for (const line of found) used.add(line);
      // Two readings in one place are unsure; a part whose row may still come whole is only not yet read.
      ranIn ||= found.some((line) => endsInDrug(line.text) || (!line.part && isTorn(line, lines)));
      torn ||= found.some((line) => isTorn(line, lines));
      // What stopped them may be the rest of them, misread: "TAKE 1 TABLET" / "JRY EVENING".
      torn ||= !!last && isTorn(last, lines) && !OTHER_LINE.test(last.text);
      const run = found
        .map((line) => line.text.trim())
        .join(" ")
        .replace(DIRECTIONS_LABEL, "");
      runs.push(run);
      rowsOf.push({ run, rows: found });
      if (goesOn || needsMore(run)) cut.add(run);
    });
    const doses = runs.filter((run) => SAYS_DOSE.test(run));
    const from = doses.length ? doses : runs;
    // A label printed twice says it twice, once maybe in part.
    const said = (run: string) => scanTokens(run).join(" ");
    const longest = from.reduce((a, b) => (said(b).length > said(a).length ? b : a), "");
    const one = from.every((run) => ` ${said(longest)} `.includes(` ${said(run)} `));
    const own = rowsOf.filter((one) => one.run === longest).map((one) => one.rows);
    if (!one || ranIn) return { answer: { unsure: true }, lines: used, own };
    // Not all in view yet: nothing to tick, and nothing said against what comes.
    return {
      answer: { value: torn || cut.has(longest) ? undefined : longest || undefined },
      lines: used,
      own,
    };
  };

  const DOSE_NEXT = new RegExp(`^(?:\\d|${any(W.doseCounts)})`, "i");
  /** A dose of a row with no verb, alone as its first word: "One", "2". */
  const DOSE_FIRST = new RegExp(`^(?:\\d{1,2}|${any(W.doseCounts)})$`, "i");
  /** What a dose is counted in: with a number before it, a row says how much to take. */
  const DOSE_OF = new RegExp(`^(?:${any(W.doseOf)}|mls?)$`);
  /**
   * Where a line's directions start, or -1: at its verb, there or after other words, at a verb the camera misread
   * by a letter or the edge of view cut ("T4KE 1", "AKE 1"), when a dose follows it, or at a dose with no verb.
   */
  const directionsStart = (text: string) => {
    if (VERB.test(text)) return 0;
    const [first = "", next = "", third = ""] = text.trim().split(/\s+/);
    const said = first.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    // No verb at all, as a pharmacist writes them: how many of what, on a row that says when ("One tablet at
    // bedtime"). A count of what the bottle holds ("30 TABLETS") says no when.
    const dose = (word: string) => DOSE_OF.test(foldSearchText(word).replace(/[^\p{L}]/gu, ""));
    if (DOSE_FIRST.test(first) && dose(next) && SAYS_WHEN.test(foldSearchText(text))) return 0;
    // A verb the edge of view cut and the camera misread beyond telling ("AVE 1 TABLET BY"): a short word that
    // names no other field, then how many of what. Filled as read, and in doubt.
    const lost =
      /^\p{L}{2,4}$/u.test(said) &&
      !ROW_WORDS.has(said) &&
      DOSE_NEXT.test(next) &&
      DOSE_OF.test(foldSearchText(third).replace(/[^\p{L}]/gu, ""));
    if (lost) return 0;
    const near =
      said.length >= 2 &&
      DOSE_NEXT.test(next) &&
      W.verbs.some(
        (verb) =>
          (verb.length > 3 && lettersApart(said, verb, 1) <= 1) ||
          (verb.endsWith(said) && verb.length - said.length <= 2),
      );
    return near ? 0 : (VERB_WITHIN.exec(text)?.index ?? -1);
  };

  /** Where another field's words start in a line, or -1: a camera ran two rows together. */
  const otherStarts = (text: string) => {
    // "NO REFILLS", "2 REFILLS": the count before the word is the refills', no word of theirs.
    const found = [OTHER_LINE, PHONE, HAS_DATE, REFILLS_BEFORE].flatMap(
      (pattern) => pattern.exec(unheld(text))?.index ?? [],
    );
    return found.length ? Math.min(...found) : -1;
  };

  /** Another field, a medicine's or a person's line: directions end there, whatever comes after. */
  const stopsDirections = (text: string, isName: (line: string) => boolean) =>
    !/\p{L}/u.test(text) ||
    isOther(text) ||
    PHONE.test(text) ||
    HAS_DATE.test(text) ||
    words(text).some(namesPeople) ||
    isDrugLine(text) ||
    isName(text);

  /** "Do not" as a row's last words, after other words: what not to do stands on the row under. */
  const ENDS_IN_NOT = new RegExp(`(?<=\\p{L}.*)\\b${any(W.doNot)}\\W*$`, "iu");
  /**
   * What it is for, begun in words that aren't plain ones and not yet ended: "… FOR SUSPECTED". The row under says
   * the rest, in words as little known.
   */
  const REASON = new RegExp(`\\b${any(W.reasonFor)}\\s+((?:\\p{L}+\\s*){1,3})$`, "iu");
  const reasonOpen = (text: string) => {
    const reason = REASON.exec(text)?.[1];
    return !!reason && words(reason).some(strange);
  };
  /**
   * A line's words before another field's, when they are plain ones. `stop`: another field's line. `skip`: words that
   * aren't plain, which a camera reads between two rows of directions (a part of another row, small print misread).
   */
  const headOf = (text: string, isName: (line: string) => boolean, still = false) => {
    // "… once daily. Do not" / "crush or chew.": the row's last words begin a sentence that goes on under it. On a
    // still only (`isStill`).
    const clear = still ? text.replace(ENDS_IN_NOT, (not) => " ".repeat(not.length)) : text;
    const at = otherStarts(clear);
    const head = (at < 0 ? text : text.slice(0, at)).trim();
    const judged = (at < 0 ? clear : head).trim();
    if (!head || stopsDirections(judged, isName)) return "stop";
    return directionsEnd(judged, isName) ? "skip" : { text: head, whole: at < 0 };
  };

  /** What a label says between a strength and its form: "100 mg/mL ORAL SOLUTION", "0.3 % OTIC SUSPENSION". */
  const FORM_LEADS = new Set(W.formLeads);
  /** The times a label prints as a grid to tick: no part of the directions when alone on a row. */
  const TIME_GRID = new RegExp(`^\\W*${any(W.timeGrid)}\\W*$`, "i");
  /** A word that takes a time after it, as a row's last: "… AT" / "BEDTIME". */
  const TAKES_TIME = new RegExp(`\\b${any(W.takesTime)}\\W*$`, "i");
  /** Another field's row in a label's short words, which are pieces of plain ones too: "REF: 2", "NO REF", "30 EA". */
  const SHORT_FIELD = new RegExp(
    `^\\W*(?:${any(W.shortRefill)}\\b.*|\\d+\\s*${any(W.shortCount)}\\b\\W*)$`,
    "i",
  );
  const plainWords = (text: string) =>
    words(text).filter((word) => /^\d+$/.test(word) || DIRECTIONS_WORDS.has(word)).length;
  const letters = (text: string) => words(text).join("");
  /** The same row read again a little lower, as a turning bottle gives it. */
  const saysAgain = (a: string, b: string) => {
    const [whole, part] = [letters(a), letters(b)];
    if (part.startsWith(whole) || lettersApart(whole, part, 2) <= 2) return true;
    // A piece of it, maybe a letter off: "AKE 1 CAPS" of "TAKE 1 CAPSULE BY".
    if (part.length < 5) return false;
    for (let at = 0; at + part.length <= whole.length; at++)
      if (lettersApart(whole.slice(at, at + part.length), part, 1) <= 1) return true;
    return false;
  };

  const PLAIN = [...DIRECTIONS_WORDS];
  /** A number that ends a range ends the directions too: "FOR 5 - 7". */
  const ENDS_IN_RANGE = new RegExp(`\\d\\s*(?:-|${any(W.rangeJoin)})\\s*\\d+\\W*$`, "i");
  /** Directions that begin in their middle: the step before was not read. */
  const MID_START = new RegExp(`^\\W*${any(W.midStart)}\\b`, "i");
  /** Words that count: without one before them, "TIMES A DAY" lost its number. */
  const COUNTS = new Set(W.countWords);
  const counts = (word: string) => /^\d+$/.test(word) || COUNTS.has(word);
  const SPANS = new RegExp(`^${any(W.spans)}$`);
  /** What may follow "every" with no number: "EVERY DAY", "EVERY OTHER DAY", "EVERY MORNING". */
  const EVERY = new Set(W.afterEvery);
  /** What is counted out: with no count before it after the verb or a joining word, the dose lost its number. */
  const COUNTED = new RegExp(`^(?:${any(W.counted)}|mls?)$`);
  const BEFORE_COUNT = new RegExp(`^(?:${any(W.verbs)}|${any(W.joins)})$`);
  /** "Time" or "times", after a count; what follows an hour; a rough count before a span; "times" alone. */
  const TIMES_ANY = new RegExp(`^${any(W.timesAny)}$`);
  const AM_PM = new RegExp(`^${any(W.amPm)}$`);
  const SOME_SPANS = new RegExp(`^${any(W.someSpans)}$`);
  const TIMES = new RegExp(`^${any(W.times)}$`);
  /**
   * The counting words of three letters, and every whole word that stands a letter from one ("sip", "new", "dog",
   * "tos"): a word here is itself wherever it stands, and any other such word is a count read wrong ("TWP", "OME").
   */
  const SHORT_COUNTS = [...COUNTS].filter((count) => count.length === 3);
  const NEAR_A_COUNT = new Set(W.nearCounts);
  /** A three-letter word that is no plain one and no count, and stands a letter from a counting word: "TWP", "OME". */
  const nearCount = (word: string) =>
    word.length === 3 &&
    !DIRECTIONS_WORDS.has(word) &&
    !COUNTS.has(word) &&
    SHORT_COUNTS.some((count) => lettersApart(word, count, 1) <= 1);
  /**
   * A number the directions lost: "EVERY HOURS", "EVERY 4 TO HOURS", "FOR DAYS", "BY MOUTH TIMES A DAY", "TAKE TABLETS
   * BY MOUTH", "TAKE TO 2 TABLETS".
   */
  const lostNumber = (text: string) => {
    const all = words(text);
    return all.some((word, i) => {
      const [before = "", after = ""] = [all[i - 1], all[i + 1]];
      // The count misread ("TWP", "OME"): a three-letter word a letter from a counting word and no whole word
      // (`NEAR_A_COUNT`) is asked about wherever it stands: after the verb, at a range's end, in a later step, a
      // limit, a length of time. A whole word is itself ("FOR DOG BITES", "1 NEW PATCH", B-3750), but before what
      // is counted or at the hour, where a count stands ("TIN TABLETS", "AT TIN PM").
      if (nearCount(before) && (COUNTED.test(word) || TIMES_ANY.test(word))) return true;
      if (nearCount(word) && AM_PM.test(after)) return true;
      if (nearCount(word) && !NEAR_A_COUNT.has(word)) return true;
      if (SPANS.test(word)) return !counts(before) && !SOME_SPANS.test(before);
      if (TIMES.test(word)) return !counts(before);
      // "SPRAY 2 TIMES …" opens on the verb, not on what is counted.
      if (COUNTED.test(word))
        return (
          (i === 0 && !counts(after)) ||
          (BEFORE_COUNT.test(before) && !(W.joinOnlyFirst.includes(before) && i > 1))
        );
      if (W.every.includes(word)) return !counts(after) && !EVERY.has(after);
      // A range lost an end: "4 TO HOURS", "EVERY TO 6", "TAKE TO 2".
      if (!W.rangeWord.includes(word)) return false;
      // "FOR UP TO 14 DAYS" is whole.
      if (counts(before) === counts(after) || (W.upTo.includes(before) && counts(after))) return false;
      return counts(before)
        ? SPANS.test(after) || COUNTED.test(after) || !after
        : BEFORE_COUNT.test(before) || W.everyBeforeRange.includes(before) || SPANS.test(all[i + 2] ?? "");
    });
  };
  /**
   * How often, or when: directions that never say it lost the row that does. A time of day counts after the word that
   * takes one ("AT BEDTIME"), never alone: a label's grid of times prints them bare.
   */
  const SAYS_WHEN = new RegExp(
    `\\b${any(W.whenWord)}\\b|\\b${any(W.timeOnce)}\\s+${any(W.perWord)}\\s+${any(W.dayWord)}\\b|\\b${any(W.whenBefore)}\\s+${any(W.dayPart)}\\b`,
    "i",
  );
  /** For how long, or within what time: "LEAVE ON FOR 8 HOURS", "MAXIMUM 3 TABLETS IN 24 HOURS". */
  const SAYS_HOW_LONG = new RegExp(
    `\\b${any(W.howLongBefore)}\\s+(?:${any(W.article)}\\s+)?\\d+\\s*${any(W.howLongSpans)}\\b`,
    "i",
  );
  /** Directions for the skin open on what to do with it, and count nothing out. */
  const ON_SKIN = new RegExp(`^\\W*${any(W.skinVerbs)}\\b`, "i");
  /** A number with the letters that make it a place in a row ("1ST"), or its "x". */
  const NUMBERED_WORD = new RegExp(`^\\d+(?:${any(W.ordinals)}|x)?$`);
  /** A word that is no plain one: a number's letters aside, directions are plain words. */
  const strange = (word: string) =>
    /\p{L}/u.test(word) && !NUMBERED_WORD.test(word) && !DIRECTIONS_WORDS.has(word);
  /** A strange word that is a plain one's start or end: the edge of view cut it ("MORN", "WICE", "HO"). */
  const cutShort = (word: string) =>
    word.length >= 2 &&
    strange(word) &&
    PLAIN.some((plain) => plain.length > word.length && (plain.startsWith(word) || plain.endsWith(word)));
  /** Any start or end of a plain word, a letter alone too. */
  const pieceOfPlain = (word: string) =>
    PLAIN.some((plain) => plain.length > word.length && (plain.startsWith(word) || plain.endsWith(word)));
  /** One that lost a letter or two only: sign enough, in a row passed over, that it was a row of theirs. */
  const cutByLittle = (word: string) =>
    word.length >= 3 &&
    cutShort(word) &&
    PLAIN.some(
      (plain) =>
        plain.length - word.length <= 2 &&
        plain.length > word.length &&
        (plain.startsWith(word) || plain.endsWith(word)),
    );
  /** Whether that doubt is of a cut row, which a turn cures: an end that needs more, or a word cut short. */
  const directionsCut = (text: string) =>
    (needsMore(text) && !ENDS_IN_RANGE.test(text)) || words(text).some(cutShort);
  /** Short words of where a medicine goes that stand a letter from a plain one ("chin", "thin"): whole as they are. */
  const WHOLE_SHORT = new Set(W.wholeShort);
  /**
   * A strange word that looks misread or cut, not merely unlisted: a piece of a plain word ("WICE"), one a letter off
   * a plain word ("TABLFT", "DAlLY"), a letter or two alone, letters with a digit among them. A whole word the list
   * doesn't hold ("MIGRAINE", "ELBOWS", "NIGHTMARES") is none: labels say what a medicine is for and where it goes
   * in any words (B-3721).
   */
  const misread = (word: string) =>
    strange(word) &&
    !WHOLE_SHORT.has(word) &&
    (word.length <= 2 ||
      /\d/.test(word) ||
      cutShort(word) ||
      // Of four letters: a plain word with one letter the camera took for another ("TAKF", "WITN"), or a longer one
      // that lost a letter ("DALY"). A whole word a letter from a plain one is itself ("FOOT", "food"; "COLD", "hold").
      (word.length === 4 &&
        PLAIN.some(
          (plain) => oneTakenFor(word, plain) || (plain.length === 5 && lettersApart(word, plain, 1) <= 1),
        )) ||
      (word.length >= 5 &&
        // A long word a letter from a short plain one is another word ("TAKEN", "take").
        PLAIN.some((plain) => plain.length >= 5 && lettersApart(word, plain, 1) <= 1)));
  /** Pairs of letters a camera takes for each other: "TABLFT", "DAlLY", "MORNIMG", "capsvle". */
  const TAKEN_FOR = new Set("ef il it lt ij od oq oc ce cg mn hn hb uv vy ao".split(" "));
  /** Whether `plain` is `word` with one letter the camera took for another: never a real word's own ("dairy", "daily"). */
  const oneTakenFor = (word: string, plain: string) => {
    if (word.length !== plain.length) return false;
    const off = [...word].flatMap((letter, i) =>
      letter === plain[i] ? [] : [[letter, plain[i]!].sort().join("")],
    );
    return off.length === 1 && TAKEN_FOR.has(off[0]!);
  };
  /**
   * Whether directions filled as read may not be right, so they are marked for the person and not shown as sure.
   * Sure only when they read whole: from their first step, to an end that needs no more, a dose, how often or when
   * (or for how long), every number in its place, no word that looks misread or cut, and most words plain ones.
   * What goes on the skin says no dose ("APPLY TO THE RASH TWICE DAILY").
   */
  const directionsInDoubt = (text: string) => {
    const all = words(text);
    return (
      MID_START.test(text) ||
      (needsMore(text) && !ENDS_IN_RANGE.test(text)) ||
      !(SAYS_DOSE.test(text) || ON_SKIN.test(text)) ||
      !(SAYS_WHEN.test(foldSearchText(text)) || SAYS_HOW_LONG.test(text)) ||
      lostNumber(text) ||
      all.some(misread) ||
      all.filter(strange).length > 0.4 * all.length
    );
  };

  /**
   * Fill first: the directions as far as they can be read, whatever is in doubt. From a verb, at a row's start or
   * after other words, down to another field's row. A label prints them large, with small print beside and between
   * (warnings, a pharmacy's lines) that a turning bottle scatters among them: rows much smaller than the first are
   * passed over, as are words that aren't plain, a row read twice (the reading with more plain words stands), and a
   * time grid's word; a row too far under the last isn't theirs. Of several runs, the largest print, then one that
   * says a dose, then the longest.
   */
  const bestDirections = (lines: readonly ScanLine[], isName: (line: string) => boolean): Directions => {
    const used = new Set<ScanLine>();
    const runs: { text: string; height: number; doubt: boolean; rows: readonly ScanLine[] }[] = [];
    // The largest print first: small print's "Take this with water" must not take a row of the directions.
    const byPrint = lines
      .map((start, i) => ({ start, i }))
      .sort((a, b) => (b.start.box?.height ?? 0) - (a.start.box?.height ?? 0));
    byPrint.forEach(({ start, i }) => {
      if (used.has(start)) return;
      const verbAt = directionsStart(start.text);
      // A hold sentence goes on directions, and never starts them.
      if (verbAt < 0 || NOT_A_DOSE.test(start.text.slice(verbAt)) || HOLDS_FIRST.test(start.text)) return;
      // Plain words before the verb are the directions' own: "ON AN EMPTY STOMACH, TAKE 1 TABLET".
      const within = verbAt > 0 && !directionsEnd(start.text.slice(0, verbAt), isName) ? 0 : verbAt;
      // A photo, a file or pasted words: every row is there, whole. What a camera follows live shows rows cut and
      // out of place for a while, and what was once taken for more of the directions stands (`fill`): on real
      // bottles the rules for a still took a neighbour's piece for their last row.
      const still = start.held === undefined;
      const first = headOf(start.text.slice(within), isName, still);
      if (typeof first === "string") return;
      const pieces = [{ line: start, text: first.text.replace(DIRECTIONS_LABEL, "") }];
      const run = () => pieces.map((piece) => piece.text).join(" ");
      const found = [start];
      const big = (line: ScanLine) => !start.box || !line.box || line.box.height >= 0.75 * start.box.height;
      // A short last row, or one cut at its start, has a lower box than the rows over it ("day" under "… TWO TIMES
      // A"): theirs when it starts where the row over it does. Small print is smaller still, and starts elsewhere.
      const lower = (line: ScanLine, last: ScanLine) =>
        !!start.box &&
        !!line.box &&
        !!last.box &&
        line.box.height >= 0.6 * start.box.height &&
        Math.abs(line.box.x - last.box.x) <= 1.5 * start.box.height;
      // The verb's row cut at its start, or a row under it that starts with no plain word: read from a cut view.
      let doubt = !VERB.test(start.text.slice(within)) && directionsStart(start.text.slice(within)) === 0;
      const rest = first.whole ? lines.slice(i + 1) : [];
      for (const [k, line] of rest.entries()) {
        const last = pieces.at(-1)!.line;
        // Under the start, or the rest of a row whose start is: the camera saw the row in two pieces.
        if (!(inColumn(start, line) || restOf(last, line))) continue;
        const small = !big(line);
        // Such a row says only plain words after its first, which the edge may have cut: small print drifts under too.
        const plainOn = words(line.text)
          .slice(1)
          .every((word) => /^\d+$/.test(word) || DIRECTIONS_WORDS.has(word));
        if (small && !(lower(line, last) && /\p{L}/u.test(line.text) && plainOn)) continue;
        // Rows stand a little over their height apart; a turning bottle drifts them, so further when more must come.
        const reach = needsMore(run()) ? 3 : 1.8;
        if (last.box && line.box && line.box.y - last.box.y > reach * last.box.height) break;
        // The same row read twice: the reading with more plain words stands.
        const twice = pieces.find((piece) => onTop(piece.line, line));
        if (twice) {
          const again = headOf(
            line.text.slice(Math.max(0, twice === pieces[0] ? directionsStart(line.text) : 0)),
            isName,
          );
          if (typeof again !== "string" && again.whole && plainWords(again.text) > plainWords(twice.text))
            twice.text = again.text.replace(DIRECTIONS_LABEL, "");
          found.push(line);
          continue;
        }
        if (pieces.some((piece) => saysAgain(piece.text, line.text))) {
          found.push(line);
          continue;
        }
        // Theirs only after a word that takes a time: "… AT" / "BEDTIME", never "… TIMES A" / "NOON".
        if (TIME_GRID.test(line.text) && !TAKES_TIME.test(run())) continue;
        // A number alone is another field's, unless directions go on under it: "FOR" / "7" / "DAYS".
        const after = rest.slice(k + 1).find((next) => inColumn(start, next) && big(next));
        const number =
          !/\p{L}/u.test(line.text) && needsMore(run()) && !!after && !directionsEnd(after.text, isName);
        const more = number ? { text: line.text.trim(), whole: true } : headOf(line.text, isName, still);
        // Another field's row in smaller print stands beside the directions, not under them: passed over.
        if (more === "stop" && small) continue;
        if (more === "stop") break;
        // Directions that cannot end where they stand ("… AS NEEDED FOR", "… every", "… Do not") go on in the row
        // under, in their print, whatever its words: what it is for is said in any. They were in doubt already,
        // and what is no plain word keeps them so. Never a heading's row ("Pres: …"), and on a still only.
        // Never a row with plain rows of theirs still under it: that one is another row's piece, or small print
        // misread, scattered among them by a turn.
        const goesOn = !!after && typeof headOf(after.text, isName) !== "string";
        const open = NEEDS_MORE.has(words(run()).at(-1) ?? "") || reasonOpen(run());
        if (more === "skip" && still && !small && !goesOn && open && !HEADING.test(line.text)) {
          const other = otherStarts(line.text);
          found.push(line);
          pieces.push({ line, text: (other < 0 ? line.text : line.text.slice(0, other)).trim() });
          if (other >= 0) break;
          continue;
        }
        // A row in their print with a word cut at an end ("WICE DAILY") is theirs, unread: they stand in doubt.
        if (more === "skip" && (!small || lower(line, last)) && words(line.text).some(cutByLittle))
          doubt = true;
        if (more === "skip") continue;
        found.push(line);
        pieces.push({ line, text: more.text });
        if (!more.whole) break;
      }
      // A "Do not" that nothing went on from is the start of a warning, as it always was: no part of them.
      const end = pieces.at(-1)!;
      end.text = end.text.replace(ENDS_IN_NOT, "").trim();
      // By the rows as they stand at the end: one read twice has its better reading by now.
      // On a still no view cut it: an unlisted word there is the label's own ("… AT ONSET OF" / "MIGRAINE").
      doubt ||= pieces.slice(1).some((piece) => {
        const [head = ""] = words(piece.text);
        return /^\p{L}+$/u.test(head) && !DIRECTIONS_WORDS.has(head) && !(still && !misread(head));
      });
      for (const line of found) used.add(line);
      runs.push({
        text: run(),
        height: start.box?.height ?? 0,
        doubt,
        rows: pieces.map((piece) => piece.line),
      });
    });
    const tallest = Math.max(0, ...runs.map((one) => one.height));
    const large = runs.filter((one) => one.height >= 0.8 * tallest);
    const doses = large.filter((one) => SAYS_DOSE.test(one.text));
    const said = (text: string) => scanTokens(text).join(" ");
    const longest = (doses.length ? doses : large).reduce<(typeof runs)[number] | undefined>(
      (a, b) => (a && said(b.text).length <= said(a.text).length ? a : b),
      undefined,
    );
    if (!longest?.text) return { answer: {}, lines: used, own: [] };
    return {
      answer: {
        value: longest.text,
        ...((longest.doubt || directionsInDoubt(longest.text)) && {
          doubt: true as const,
        }),
        // A run's own doubt is of its rows' starts.
        ...((longest.doubt || directionsCut(longest.text)) && { cut: true as const }),
      },
      lines: used,
      own: runs.filter((one) => one.text === longest.text).map((one) => one.rows),
    };
  };

  // ---------------------------------------------------------------------------
  // The other fields
  // ---------------------------------------------------------------------------

  /** Each value beside a word, or alone on the next line. */
  /** A count with a comma, read whole: "1,000" is a thousand, "1,5" one and a half. Marked wherever it fills. */
  const wholeCount = (value: string | undefined) => value?.replace(/,(?=\d{3}$)/, "").replace(",", ".");
  /** A date whose first two numbers could each be the month, and differ. */
  const EITHER_WAY = /^(0?[1-9]|1[0-2])[/.-](?!\1[/.-])(0?[1-9]|1[0-2])[/.-]\d/;
  /** A word only a label whose dates may say the day first prints (`dayFirst`). */
  const DAY_FIRST_LABEL = new RegExp(`\\b${any(W.dayFirst)}\\b`, "i");
  const rowOf = (line: string | Row): Row => (typeof line === "string" ? { text: line } : line);
  /**
   * Where the value of a heading alone on its row stands: the nearest row under it that starts where it does, in
   * any print (a table's headings are small over their values, and so is a rail's down a label's side). Never the
   * row that only comes next in reading order: that is the next column's heading, or the first value of the row
   * under. Rows with no place (text that was pasted) are taken in their order.
   */
  const underAt = (rows: readonly Row[], i: number) => {
    const box = rows[i]?.box;
    if (!box) return rows[i + 1] && !rows[i + 1]!.box ? i + 1 : -1;
    let [found, near] = [-1, Infinity];
    rows.forEach((row, k) => {
      if (!row.box || k === i) return;
      const [print, down] = [Math.max(box.height, row.box.height), row.box.y - box.y];
      if (down <= 0.4 * print || down >= 3 * print || Math.abs(row.box.x - box.x) > 2 * print) return;
      if (down < near) [found, near] = [k, down];
    });
    // A value under two rows of one line is the nearer one's. What a camera follows live (its rows say how long
    // they were held) has each row where it stood when it was last seen whole, and a turn carries a heading that
    // came into view late over the next column's value, its own maybe never read: there, a value two rows of the
    // line could take is neither's. The one that took it while it stood alone over it keeps it (`fill`).
    const value = rows[found]?.box;
    if (!value) return found;
    const live = rows[i]!.held !== undefined;
    const off = Math.abs(box.x - value.x);
    const other = rows.some((row, k) => {
      if (k === i || k === found || !row.box) return false;
      const print = Math.max(box.height, row.box.height);
      if (Math.abs(row.box.y - box.y) >= 0.5 * print) return false;
      const its = Math.abs(row.box.x - value.x);
      // Live, "could take" is wide: the turn may have carried either row most of a column's width.
      return live ? its <= 8 * Math.max(print, value.height) : its < off;
    });
    return other ? -1 : found;
  };
  /** What a value alone on its row may be, by its shape: a number of any length, a count, a count of refills. */
  const NUMBER_ALONE = /^(\d[\d-]*)$/;
  const COUNT_ALONE = new RegExp(
    `^(\\d{1,5}(?:[.,]\\d+)?)(?:\\s*(?:ml|g|gm|oz|${any(W.countedAlone)}))?$`,
    "i",
  );
  const REFILLS_SHAPE = /^(\d{1,2})$/;
  const RX_ALONE = new RegExp(`^(${RX_NUMBER})$`, "i");
  /** A count is no number of six digits or more: that is a prescription's. */
  const countShaped = (value: string | undefined) =>
    value && /^\d{1,5}(?:[.,]\d+)?$/.test(value) ? value : undefined;
  /** A prescription's number is no phone's. */
  const rxShaped = (value: string | undefined) => (value && !PHONE_ONLY.test(value) ? value : undefined);
  /** Each value beside a word, or alone under it (`underAt`) in the shape `fits`; with the rows it was read from. */
  const besideRows = (lines: readonly (string | Row)[], pattern: RegExp, fits: RegExp = NUMBER_ALONE) => {
    const rows = lines.map(rowOf).map((row) => (pattern === RX ? row : { ...row, text: zeroed(row.text) }));
    return rows.map(({ text }, i) => {
      const match = pattern.exec(text);
      if (!match) return;
      if (match[1]) return { value: match[1], at: [i] };
      if (/\W*$/.exec(text.slice(match.index + match[0].length))?.index !== 0) return;
      const under = underAt(rows, i);
      const value = fits.exec(rows[under]?.text.trim() ?? "")?.[1];
      return value ? { value, at: [i, under] } : undefined;
    });
  };
  const beside = (lines: readonly (string | Row)[], pattern: RegExp, fits?: RegExp) =>
    besideRows(lines, pattern, fits).map((found) => found?.value);
  /**
   * Each prescription's number beside its heading or under it. One in a phone's shape ("660-1842") only right after
   * a heading that starts its row, or under one alone on its row that says "number": after "… RX" it is a shop's
   * phone, and under a shop's name too.
   * Fill first only, and in doubt there.
   */
  const rxNumbers = (lines: readonly (string | Row)[]) => {
    const rows = lines.map(rowOf);
    return besideRows(rows, RX, RX_ALONE).map((found) =>
      found && (found.at.length === 1 ? RX_FIRST : RX_HEAD_ALONE).test(rows[found.at[0]!]!.text)
        ? found.value
        : rxShaped(found?.value),
    );
  };

  /** The count of refills each row says itself. */
  const refillsInRow = (rows: readonly Row[]) =>
    rows.map(({ text }) => {
      const count = refillsSaid(text);
      return count && (/^\d/.test(count) ? String(Number(count)) : "0");
    });
  const refillsIn = (lines: readonly (string | Row)[]) => {
    const alone = beside(lines, REFILLS_ALONE, REFILLS_SHAPE);
    return refillsInRow(lines.map(rowOf)).map((count, i) => count ?? alone[i]);
  };

  /** The rows whose own reading is the value. */
  const saying = (found: readonly (string | undefined)[], value: string) =>
    found.flatMap((one, i) => (one === value ? [i] : []));
  /** As `beside` reads: the row with the word, and the row under it when the value stands alone there. */
  const besideAt = (rows: readonly Row[], pattern: RegExp, value: string, fits?: RegExp) =>
    besideRows(rows, pattern, fits).flatMap((found) => (found?.value === value ? found.at : []));
  /** The rows that give this value to the quantity's own readers, or the refills', by each way they read, the surest first. */
  const countWays = (key: "quantity" | "refillsLeft", rows: readonly Row[], value: string): number[][] => {
    if (key === "quantity")
      return [
        besideAt(rows, QUANTITY, value, COUNT_ALONE),
        saying(
          rows.map(({ text }) => QUANTITY_OF.exec(text)?.[1]),
          value,
        ),
        saying(
          rows.map(({ text }) => countSigned(text)),
          value,
        ),
      ];
    const inRow = refillsInRow(rows);
    return [
      saying(inRow, value),
      besideAt(rows, REFILLS_ALONE, value, REFILLS_SHAPE).filter((i) => inRow[i] === undefined),
    ];
  };

  /** The rows with this field's word whose count is the row under them: the same number in one is another field's. */
  const labelsOver = (key: "quantity" | "refillsLeft", rows: readonly Row[], value: string) => {
    const inRow = key === "refillsLeft" ? refillsInRow(rows) : [];
    const found =
      key === "quantity"
        ? besideRows(rows, QUANTITY, COUNT_ALONE)
        : besideRows(rows, REFILLS_ALONE, REFILLS_SHAPE);
    return found.flatMap((one, i) =>
      one?.value === value && one.at.length > 1 && inRow[i] === undefined ? [i] : [],
    );
  };

  /** Where a row's own count of this field stands, and the count. */
  const countAt = (key: "quantity" | "refillsLeft", text: string) => {
    const match =
      key === "quantity"
        ? [QUANTITY, QUANTITY_OF].map((pattern) => pattern.exec(zeroed(text))).find((found) => found?.[1])
        : refillsMatch(text);
    const count = match?.[1];
    if (!match || !count || !/^\d+(?:[.,]\d+)?$/.test(count)) return null;
    return { count, at: match.index + match[0].lastIndexOf(count) };
  };
  /** What may stand against a count's number: what is counted, or a measure. */
  const COUNTS_OF = new RegExp(`^(?:x|ml|g|gm|oz|${any(W.countedAlone)}|${any(W.shortCount)})$`, "i");
  /**
   * Whether a count was printed with a letter in it ("3O", "3B"), with one read for its first digit ("l0"), or in
   * two parts ("3 0", "3 O"): it may be another.
   */
  const isOdd = (key: "quantity" | "refillsLeft", text: string) => {
    const at = countAt(key, text)?.at ?? (/^\s*\d/.test(text) ? text.search(/\d/) : -1);
    if (at < 0) return false;
    if (/(?<![\p{L}\d])[li|]{1,2}$/iu.test(text.slice(0, at))) return true;
    const printed = text.slice(at);
    const letters = (/^\d[\p{L}\d]*/u.exec(printed)?.[0] ?? "").replace(/^\d+/, "");
    // Letters that stand for digits, alone or before what is counted ("3O", "3OEA"), or with digits among them.
    const forDigits = new RegExp(
      `^(?:[oilzsb|]{1,2}|o(?!(?:zs?|unces?|dt)$).*|[il]+(?:ml|${any(W.countedAlone)})|\\D*\\d.*)$`,
      "i",
    );
    // A zero read as a letter behind the point ("3.5O7").
    if (/^\d+[.,]\d*o[\do]*(?!\p{L})/iu.test(printed)) return true;
    return (
      (!!letters && !COUNTS_OF.test(letters) && !formOf(letters) && forDigits.test(letters)) ||
      new RegExp(`^\\d (?:\\d|o{1,2})(?![\\p{L}\\d/-])(?!\\s*${REFILL_WORD}\\b)`, "iu").test(printed) ||
      /^\d o{1,2}(?:ea|tabs?|caps?|ml)?(?![\p{L}\d])/iu.test(printed)
    );
  };

  /** A row with its own count of this field standing, and the same number anywhere else in it (another field's) put out. */
  const ownCount = (key: "quantity" | "refillsLeft", text: string) => {
    const said = countAt(key, text);
    if (!said) return text;
    const { count, at: own } = said;
    // A letter in its place: how many words the row holds, and which end each stands at, stay as printed.
    return text.replace(/(?<![\p{L}\d.,/-])\d+(?![\p{L}\d/-]|[.,]\d)/gu, (number, at: number) =>
      at !== own && Number(number) === Number(count) ? "x" : number,
    );
  };

  const NAMED_DAY = new RegExp(`^(${any(W.months)})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$`, "i");
  /** A printed US date as "YYYY-MM-DD"; null when it's no day, or its order can't be month first. */
  const printedDay = (text: string): string | null => {
    const named = NAMED_DAY.exec(text.trim());
    const [month, day, year] = named
      ? [W.months.indexOf(named[1]!.toLowerCase()) + 1, Number(named[2]), Number(named[3])]
      : (text.trim().match(/\d+/g) ?? []).map(Number);
    if (!month || !day || year === undefined) return null;
    const full = year < 100 ? 2000 + year : year;
    const at = new Date(Date.UTC(full, month - 1, day));
    if (at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return null;
    return at.toISOString().slice(0, 10);
  };

  /**
   * What names a date alone on its row: the headings it stands under (`underAt`), as in a table's columns, else the
   * row before it; but first the fill date's heading on its own line, left of it, or another date's, unless that one
   * has no colon and the fill date's stands over it.
   */
  const headingOf = (rows: readonly Row[], i: number) => {
    const box = rows[i]?.box;
    const beside =
      box &&
      rows
        .filter(
          (row) =>
            !!row.box &&
            row.box.x < box.x &&
            Math.abs(row.box.y - box.y) < 0.5 * Math.max(row.box.height, box.height),
        )
        .sort((a, b) => b.box!.x - a.box!.x)[0]?.text;
    const under = rows.flatMap((row, k) =>
      k !== i && /\p{L}/u.test(row.text) && underAt(rows, k) === i ? [row.text] : [],
    );
    const above = under.length ? under.join(" ") : (rows[i - 1]?.text ?? "");
    if (!beside || HAS_DATE.test(beside)) return above;
    if (namesFill(beside)) return beside;
    // Any other date's heading beside it, and one with a fill's word that isn't the fill date's.
    const other = NOT_FILLED.test(beside) || FILLED.test(beside);
    return other && (/:\s*$/.test(beside) || !FILLS.test(above) || !namesFill(above)) ? beside : above;
  };
  /** The dates named as the fill date, none after `today`: that one is another date misnamed. */
  const fillDateIn = (lines: readonly (string | Row)[], today: string) => {
    const found: string[] = [];
    const rows: number[] = [];
    const placed = lines.map(rowOf);
    placed.forEach(({ text: line }, i) => {
      let from = 0;
      for (const match of line.matchAll(DATE)) {
        // The words between the last date and this one name it; a date alone is named by the line above.
        const before = line.slice(from, match.index);
        from = match.index + match[0].length;
        const own = /\p{L}/u.test(before);
        const said = own ? before : headingOf(placed, i);
        if (!namesFill(said) || (!own && HAS_DATE.test(said))) continue;
        const day = printedDay(match[0]);
        if (day && day <= today) {
          found.push(match[0]);
          rows.push(i);
        }
      }
    });
    const days = new Set(found.map(printedDay));
    return { found, rows, answer: days.size > 1 ? { unsure: true as const } : { value: found[0] } };
  };

  /** How old a date no word names may be and still be when a bottle was filled: older ones are births and the like. */
  const OLDEST_YEARS = 2;
  /**
   * Fill first: with no date named as the fill date, the first whose own label doesn't name another, isn't to come and
   * isn't old; one with a fill's word before the rest. A guess, and marked as one: a likely date with a "?" is worth
   * more than an empty box, so a label not fully known or read ("DAQE FILLED") keeps its date.
   */
  const anyDateIn = (lines: readonly (string | Row)[], today: string) => {
    const rows = lines.map(rowOf);
    const oldest = `${Number(today.slice(0, 4)) - OLDEST_YEARS}${today.slice(4)}`;
    let guess: string | undefined;
    for (const [i, { text }] of rows.entries()) {
      let from = 0;
      for (const match of text.matchAll(DATE)) {
        const before = text.slice(from, match.index);
        from = match.index + match[0].length;
        // A row over it that has its own value already ("REFILLS: 2") heads nothing, nor does a maker's name.
        const label = /\p{L}/u.test(before)
          ? before
          : /\p{L}/u.test(text)
            ? text
            : headingOf(rows, i).replace(
                /^.*\d\W*$|^\W*(?:mfr|mfg)\b(?!.*\b(?:date|fill(?:ed)?|dispensed)\b)\W*\p{L}.*$/iu,
                "",
              );
        if (namesOther(label)) continue;
        const day = printedDay(match[0]);
        if (!day || day > today || day < oldest) continue;
        if (FILLS.test(label)) return match[0];
        guess ??= match[0];
      }
    }
    return guess;
  };

  const NAME_STOP = new RegExp(`\\d|\\b(?:${any(W.nameStop)}|rx)\\b`, "i");
  /** The front of a line up to a digit or another field's word. */
  const nameUpTo = (text: string) => {
    const cut = NAME_STOP.exec(text);
    return text
      .slice(0, cut?.index)
      .replace(/^[^\p{L}\p{N}]+|[\s:.,#(-]+$/gu, "")
      .trim();
  };

  /** A word twice running: two parts of a row joined a word too far ("DR. R. R. PLACEHOLDER"). */
  const saidTwice = (name: string) => words(name).some((word, i, all) => word === all[i + 1]);

  const prescribersIn = (lines: readonly string[]) =>
    lines.map((line) => {
      // A heading the reader doesn't know still stands before a doctor's title: "PRSCBR: DR. A. PLACEHOLDER".
      const said = (PRESCRIBER.exec(line) ?? PRESCRIBER.exec(line.replace(HEADING, "")))?.[1];
      const name = nameUpTo(said ?? (CREDENTIAL.test(line) ? line.replace(HEADING, "") : ""));
      // A label's word misread is no part of a name.
      const isName = words(name).length >= 2 && words(name).length <= 6 && !words(name).some(namesPeople);
      return isName && !SENTENCE.test(line) && !saidTwice(name) ? name : undefined;
    });
  const prescriberIn = (lines: readonly string[]): Answer => only(prescribersIn(lines));

  const pharmaciesIn = (lines: readonly string[]) =>
    lines.map((line) => {
      if (!PHARMACY.test(line) || SENTENCE.test(line.replace(NAMED_THE, ""))) return;
      const name = nameUpTo(line);
      const isName = PHARMACY.test(name) && words(name).length >= 2 && words(name).length <= 6;
      return isName && !saidTwice(name) ? name : undefined;
    });
  const pharmacyIn = (lines: readonly string[]): Answer => only(pharmaciesIn(lines));

  /**
   * Fill first: a shop named by a word that says other things too ("MAPLE EXAMPLE DRUG", "… MARKET RX", "… Chemists
   * & Gifts"). Its name only after another word, on a row of a few words with no number, colon or form: never a
   * heading ("Drug Facts", "RX ONLY"), a sentence or a medicine's row.
   */
  const SHOP = new RegExp(
    `^[\\p{L}\\s.'’&-]*?[\\p{L}'’]{3,}\\s+(?:${any(W.shopLoose)}|rx)(?![\\p{L}\\p{N}])[\\p{L}\\s.'’&-]*$`,
    "iu",
  );
  const isShop = (line: string) =>
    SHOP.test(line) &&
    !SENTENCE.test(line) &&
    words(line).length >= 2 &&
    words(line).length <= 6 &&
    !words(line).some((word) => formOf(word));
  const shopsIn = (lines: readonly string[], matchName: LabelLists["matchName"]) =>
    lines.map((line) =>
      isShop(line) && !words(line).some((word) => matchName(word) !== null)
        ? line.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").trim()
        : undefined,
    );
  /** Fill first: a count after its sign, alone on a row or ending a medicine's ("#30"): never a shop's "#227". */
  const countSigned = (line: string) =>
    (/^\W*#\s*(\d{1,3})(?=\s|$)/.exec(line) ??
      (strengthIn(line) ? /\s#\s*(\d{1,3})\s*$/.exec(line) : null))?.[1];
  /** Fill first: a prescription's number after "No." alone on its row, where no row says "Rx". */
  // Its letters and hyphen with it ("No. FF-7042"), as a clinic's dispensary prints them.
  const NUMBERED = new RegExp(`^\\W*${any(W.numberAlone)}\\b[.:]?\\s*((?:[a-z]{1,3}-)?\\d{4,9})\\s*$`, "i");
  /** Fill first: how much of a cream, powder or liquid, alone on a row with no word ("60 g"). */
  const WEIGHT_ALONE = /^\W*(\d{1,4})\s*(?:g|gm|grams?|ml|oz)\W*$/i;

  /** Fill first: a prescription's number after its word misread ("R× 6104427"), and the count of a part fill ("QTY: 60/180"). */
  const RX_MISREAD = /^\W*r\S?\W*(\d{6,8})(?![\d/-])/i;
  const QUANTITY_OF = new RegExp(
    `\\b${any(W.quantityOfMore)}\\b[\\s.:#]*(\\d+)\\s*\\/\\s*\\d+(?![\\d/])`,
    "i",
  );
  /** A label's short word for the prescriber, "PRSCBR:", which a camera reads many ways. */
  const PRSCBR = /^\W*(\p{L}{4,8})\s*[:.]?\s+(\p{L}\.?\s+\p{L}[\p{L}'’-]+)\s*$/u;
  const shortPrescribers = (lines: readonly string[]) =>
    lines.flatMap((line) => {
      const [, word = "", name = ""] = PRSCBR.exec(line) ?? [];
      return word && W.prescriberShort.some((short) => lettersApart(word.toLowerCase(), short, 2) <= 2)
        ? [name.replace(/\s+/g, " ")]
        : [];
    });
  /** A row of a name's words and nothing else: what a narrow label wrapped off the row beside it. */
  const isNameRow = (line: string | undefined): line is string =>
    !!line &&
    /^[\p{L}\s.,'’-]+$/u.test(line) &&
    words(line).length <= 3 &&
    !OTHER_LINE.test(line) &&
    !VERB.test(line) &&
    !words(line).some((word) => formOf(word) || DIRECTIONS_WORDS.has(word));

  /**
   * The row a narrow label wrapped this one onto (`way` 1), or off (-1): the nearest under it, or over it, that
   * starts where it does, in its print. Never a row that only comes next in reading order: one beside it, another
   * column's, small print. Rows with no place (text that was pasted) are taken in their order.
   */
  const wrapAt = (rows: readonly Row[], i: number, way: 1 | -1) => {
    const box = rows[i]?.box;
    if (!box) return rows[i + way] && !rows[i + way]!.box ? i + way : -1;
    let [found, near] = [-1, Infinity];
    rows.forEach((row, k) => {
      if (!row.box || k === i) return;
      const [print, down] = [Math.max(box.height, row.box.height), way * (row.box.y - box.y)];
      const same = Math.min(box.height, row.box.height) >= 0.8 * print;
      if (!same || down <= 0.5 * print || down >= 2.5 * print || Math.abs(row.box.x - box.x) > 1.5 * print)
        return;
      if (down < near) [found, near] = [k, down];
    });
    return found;
  };

  /**
   * Fill first: a prescriber or a pharmacy a narrow label wrapped over two rows. "Prescriber: DR. R." over
   * "PLACEHOLDER", "PRESCRIBED BY:" over the name; "MAPLE EXAMPLE" over "PHARMACY", or over "DRUGS 555-0142".
   * Each with the two rows it was read from.
   */
  const wrappedPrescribers = (rows: readonly Row[]) =>
    rows.flatMap(({ text: line }, i) => {
      const said = PRESCRIBER.exec(line)?.[1];
      const at = wrapAt(rows, i, 1);
      const under = rows[at]?.text;
      if (said === undefined || SENTENCE.test(line) || !isNameRow(under) || words(under).some(namesPeople))
        return [];
      const name = nameUpTo(`${said} ${under}`);
      return words(name).length >= 2 && words(name).length <= 6 ? [{ value: name, at: [i, at] }] : [];
    });
  const wrappedPharmacies = (rows: readonly Row[]) =>
    rows.flatMap(({ text: line }, i) => {
      const at = wrapAt(rows, i, -1);
      const over = rows[at]?.text;
      if (!PHARMACY.test(line) || SENTENCE.test(line) || words(nameUpTo(line)).length > 1) return [];
      return isNameRow(over) && PHARMACY.test(nameUpTo(line))
        ? [{ value: `${over.trim()} ${nameUpTo(line)}`, at: [at, i] }]
        : [];
    });

  /** A pharmacy's row that names nobody: which pharmacy it is stands over it, or nowhere. */
  const NO_ONES = new RegExp(`^${any(W.noOnes)}$`);
  const namesNoOne = (name: string) => words(name).every((word) => NO_ONES.test(word));
  /** A house that keeps a pharmacy of its own. */
  const HOUSE = new RegExp(`\\b${any(W.house)}\\b`, "i");
  /**
   * Fill first: a house's own pharmacy, printed over two rows ("… MEDICAL CENTER" over "OUTPATIENT PHARMACY"): both
   * rows are its name when the row over it (`wrapAt`) is a house's and nothing else.
   */
  const housePharmacies = (rows: readonly Row[]) =>
    rows.flatMap(({ text: line }, i) => {
      const name = nameUpTo(line);
      if (!PHARMACY.test(name) || SENTENCE.test(line) || !namesNoOne(name)) return [];
      const at = wrapAt(rows, i, -1);
      const over = rows[at]?.text.trim();
      return over && HOUSE.test(over) && /^[\p{L}\s.,'’&-]+$/u.test(over) && words(over).length <= 6
        ? [{ value: `${over} ${name}`, at: [at, i] }]
        : [];
    });

  // ---------------------------------------------------------------------------
  // The name
  // ---------------------------------------------------------------------------

  /** What the pill looks like: "ROUND WHITE TABLET", "Imprinted with L 10". Never the medicine's name. */
  const DESCRIBES = new RegExp(`\\b${any(W.describesWith)}\\b|\\b${any(W.describes)}\\b`, "i");

  /**
   * A maker's package says how much it holds ("NET WT 30 g", "Net Contents 8.5 g", "2.5 mL Sterile") and what each
   * gram is made of ("Each gram contains 1 mg …"): rows that give no strength and no name. What each tablet, capsule
   * or puff contains is the strength itself.
   */
  const PACKAGE_HOLDS = new RegExp(
    `\\b${any(W.packageHolds)}\\b|^\\W*\\d+(?:\\.\\d+)?\\s*(?:g|ml|oz)\\s+${any(W.sterile)}\\b`,
    "i",
  );
  const RX_ONLY = new RegExp(`\\brx\\s+${any(W.only)}\\b`, "i");

  /** A maker's package, not a pharmacy's label: it says what it holds, or that it needs a prescription. */
  const isPackage = (line: string) => PACKAGE_HOLDS.test(line) || RX_ONLY.test(line);
  /** The mark of the standard a maker's package names after the form ("Cream USP"): no word of a name. */
  const STANDARD = /^(?:usp|nf|bp)$/;

  /** What a label puts before the medicine's name. */
  const NAME_LABEL = new RegExp(`^\\W*${any(W.nameHead)}(?:\\s+${any(W.nameWord)})?\\s*:\\s*`, "i");

  const isNamePart = (word: string) => isRelease(word) || isSaltOrSpelledRelease(word);

  /**
   * Where a row says "Dr" as a doctor's title, not as delayed release. Sure only by proof: a point, and then a
   * word that may be a surname and is no plain one. `unsure`: "DR" or "Dr" with no point before such a word (a maker's
   * name may follow the release), a plain word after a "Dr." ("Dr. May"), or nothing after it. Before a form's word it
   * is the release.
   */
  const titleIn = (line: string): { at: number; unsure: boolean } | null => {
    for (const found of line.matchAll(/(?<![\p{L}\p{N}-])dr(?![\p{L}\p{N}])([\s.,:;-]*)([\p{L}'’]*)/giu)) {
      const [said, gap = "", next = ""] = found;
      const point = gap.includes(".");
      const ends = !line.slice(found.index + said.length).trim();
      const over = line.slice(0, found.index);
      const amongCapitals = said.startsWith("Dr") && /\p{Lu}{3}/u.test(over) && !/\p{Ll}/u.test(over);
      const word = foldSearchText(next);
      if (next) {
        const ofForm = !!formOf(word) || ofItsUse(word) || STANDARD.test(word);
        if (ofForm && !point) continue;
        // One letter is a doctor's initial, whatever word it is besides ("DR A PLACEHOLDER").
        const plain =
          word.length > 1 &&
          (isNamePart(word) || DIRECTIONS_WORDS.has(word) || namesPeople(word) || OTHER_LINE.test(next));
        // Ending its row such a word may be a surname still ("DR MAY").
        if (plain && !point && !amongCapitals && !(ends && DIRECTIONS_WORDS.has(word))) continue;
        return { at: found.index, unsure: ofForm || plain || !point };
      }
      if (!ends || !(point || amongCapitals)) continue;
      return { at: found.index, unsure: true };
    }
    return null;
  };
  /**
   * A phrase of Spanish directions, from its verb to the row's end or a full stop: "TOME 1 TABLETA POR ". An English
   * verb leads to no Spanish article ("SPRAY LA").
   */
  const SPANISH = wordsFor(["es"]);
  const FROM_VERB = new RegExp(`\\b${any(SPANISH.verbs)}\\b((?:[^.]|\\.(?=\\d))*)$`, "iu");
  const PHRASE_WORDS = directionsWordsOf(ALL_WORDS);
  const ofPhrase = (word: string) =>
    /^\d/.test(word) || PHRASE_WORDS.has(word) || Object.hasOwn(ALL_WORDS.forms, word) || !!formOf(word);
  const feminine = (word: string) => /..(?:a|cion|che|iel)$/.test(word);
  /**
   * What each "la" of a row may be besides the release: Spanish's article. `sure` only in a phrase of directions that
   * began with its verb ("TOME 1 TABLETA POR LA BOCA"). Elsewhere it may be either: `after` a word like "por" it is
   * read as the article, `before` a feminine word as the release, and the name is asked about both ways.
   */
  const articlesIn = (line: string) =>
    [...line.matchAll(/(?<![\p{L}\p{N}-])la(?![\p{L}\p{N}-])/giu)].flatMap(({ index }) => {
      const over = line.slice(0, index);
      const next = words(line.slice(index + 2))[0] ?? "";
      const after = /^(?:por|en|bajo|sobre|con|de|a|toda)$/.test(words(over).at(-1) ?? "");
      const before = feminine(next) && ofPhrase(next);
      if (!after && !before) return [];
      const phrase = FROM_VERB.exec(over)?.[1];
      // Right after a strength it is the medicine's still; after "por" a strength is the dose's ("TOME 5 ML POR LA").
      const sure =
        phrase !== undefined && (after || strengthIn(phrase) === null) && words(phrase).every(ofPhrase);
      return [{ index, is: sure ? ("sure" as const) : after ? ("after" as const) : ("before" as const) }];
    });
  /** The row with each "la" that is read as the article blanked, letter for letter. */
  const withoutArticle = (line: string) =>
    articlesIn(line)
      .filter(({ is }) => is !== "before")
      .reduce((text, { index }) => `${text.slice(0, index)}  ${text.slice(index + 2)}`, line);
  /** Whether a "la" of the row may be the article or the release. */
  const mayBeArticle = (line: string) => articlesIn(line).some(({ is }) => is !== "sure");
  /**
   * Whether a row has a "la" that isn't surely the article: a name read without it may have lost its release. On a row
   * with no name or strength (`bare`) only one that follows the medicine's own words ("24 HORAS LA CAPSULA",
   * "CLORHIDRATO LA CAPSULA") or stands before a form's English word, where no article does; never "AGITE BIEN LA
   * SUSPENSION" or a place's.
   */
  const leavesLa = (row: string, bare: boolean) => {
    const line = row.slice(0, titleIn(row)?.at);
    const said = articlesIn(line);
    return [...line.matchAll(/(?<![\p{L}\p{N}-])la(?![\p{L}\p{N}-])(?!\W+\d{5}\b)/giu)].some(({ index }) => {
      if (said.some((one) => one.index === index && one.is === "sure")) return false;
      const last = words(line.slice(0, index)).at(-1);
      const next = words(line.slice(index + 2))[0] ?? "";
      return (
        !bare ||
        !last ||
        /^(?:tablets?|capsules?|caplets?|softgels?)$/.test(next) ||
        /^(?:\d+|h|horas?)$/.test(last) ||
        !!formOf(last) ||
        ofItsUse(last) ||
        // A salt, in Spanish by its ending: "CLORHIDRATO", "CLORURO".
        isNamePart(last) ||
        /...(?:ato|uro)$/.test(last)
      );
    });
  };
  /** How long it lasts or how it is given, which a release may stand after: "24 HR TABLET ER", "ORAL TABLET ER". */
  const ofItsUse = (word: string) => FORM_LEADS.has(word) || /^\d*(?:hr|hrs|hour|hours)$/.test(word);
  const withoutTitle = (line: string) => withoutArticle(line.slice(0, titleIn(line)?.at));

  /**
   * What of a line may be the name: its words before the strength, but its form's, and the salt and release
   * printed after ("10 MEQ TABLET ER", "25 MG SUCCINATE"), which are still which medicine it is.
   */
  const nameOn = (row: string, matchName: LabelLists["matchName"]): NamePart => {
    const title = titleIn(row);
    const line = withoutTitle(row);
    const found = strengthIn(line);
    const strength = found === "open" ? null : found;
    const plain = line.replace(NAME_LABEL, "");
    const before = strength ? plain.slice(0, Math.max(0, strength.at - (line.length - plain.length))) : plain;
    const kept = wordsIn(before).filter((word, i) => i === 0 || !formOf(word.lower));
    const after = strength
      ? words(line.slice(strength.end)).filter((word) => !formOf(word) && !/^\d/.test(word))
      : [];
    const strange = after.filter((word) => !isNamePart(word));
    // Among words that aren't a name's, a salt may be anything ("LOW SODIUM"), so the name can't be told.
    // Past a word that is no name's, a release may be the end of a person's name ("JANE PARK ER").
    const foreign = after.findIndex((word) => !isNamePart(word) && !ofItsUse(word));
    const until = foreign < 0 ? after.length : foreign;
    const parts = strange.length ? after.slice(0, until).filter(isRelease) : after;
    const loose = !!title?.unsure || after.slice(until).some(isRelease);
    return {
      text: [...kept.map((word) => word.raw), ...parts.map((word) => word.toUpperCase())]
        .join(" ")
        .replace(/^[\s,;:-]+|[\s,;:-]+$/g, ""),
      loose,
      cut:
        loose ||
        strange.some((word) => matchName(word)) ||
        (strange.length > 0 && after.some(isSaltOrSpelledRelease)),
    };
  };

  const isNameLine = (matchName: LabelLists["matchName"]) => (line: string) =>
    matchName(nameOn(line, matchName).text) !== null;

  /** A line that ends before its name does: "HYDROCODONE-". */
  const ENDS_OPEN = /[-/+&]\s*$/;
  /** A doctor's title, or a word of a place's name, as much as a release. */
  const MAY_BE_A_PERSON = /^\W*(?:dr|la|sa)\W*$/i;

  /**
   * The name that starts on line `i`, with the lines under it that go on with it ("METOPROLOL SUCCINATE" /
   * "ER 25 MG TABLET"), and the line after the last of them.
   */
  const nameFrom = (
    lines: readonly string[],
    i: number,
    matchName: LabelLists["matchName"],
    torn: ReadonlySet<string>,
    lacking: ReadonlySet<string>,
  ) => {
    let { text, cut } = nameOn(lines[i]!, matchName);
    let line = lines[i]!;
    // More of it may stand in the rest of its row, before it too: "GLIPIZIDE-" and "METFORMIN HCL".
    cut ||= lacking.has(line);
    let next = i + 1;
    for (; next < lines.length; next++) {
      const open = ENDS_OPEN.test(line);
      const more = nameOn(lines[next]!, matchName);
      const said = words(more.text).filter((word) => !formOf(word));
      // Another medicine's own line, unless this one's goes on.
      if (!said.length || (!open && matchName(more.text))) {
        // A row of its strength that lost a release: maybe this name's.
        if (!said.length && more.loose && strengthIn(lines[next]!)) cut = true;
        break;
      }
      if (!open && !said.every(isNamePart)) {
        const [first = "", second = ""] = words(lines[next]!);
        // A name's word among others, or words beside the strength this name lacks: a part misread.
        if (isSaltOrSpelledRelease(first) || (isRelease(first) && formOf(second))) cut = true;
        if (strengthIn(lines[next]!) && !strengthIn(line) && !OTHER_LINE.test(lines[next]!)) cut = true;
        break;
      }
      // A torn part is maybe this row again, misread: "xL 500 MG" for "HCL 500 MG".
      if (MAY_BE_A_PERSON.test(lines[next]!) || torn.has(lines[next]!)) cut = true;
      text +=
        (open ? (/[-/]\s*$/.exec(line)?.[0].trim() ?? " ") : " ") +
        more.text
          .split(" ")
          .filter((word) => !formOf(word))
          .join(" ");
      cut ||= more.cut;
      line = lines[next]!;
    }
    return { text, cut: cut || ENDS_OPEN.test(line), next };
  };

  /** Whether `value` is the number that starts or ends the line: where the edge of view cuts one. */
  const atAnEnd = (line: string, value: string) => {
    const said = scanTokens(line);
    const same = (word: string | undefined) => word !== undefined && Number(word) === Number(value);
    return /^\d+$/.test(value) ? same(said[0]) || same(said.at(-1)) : [said[0], said.at(-1)].includes(value);
  };

  /**
   * Whether a value was read off the edge of view: at least one row says its words whole, and in every row that
   * does it starts the row where the row's left end was cut, or ends it where its right end was (`ScanLine.edge`).
   * More of it may stand beyond: a "30" may be a "300", a shop's name the start of a longer one. Said once away from
   * a cut end, it was read whole, and so it was when its word at that end is one `whole` knows a row to start, or
   * end, with (a listed medicine, a unit, "pharmacy"): an edge cuts a word into no such word. `printed`: how a row
   * prints the value, where the value isn't the row's own words (a day).
   */
  const offEdge = (
    value: string,
    lines: readonly Pick<ScanLine, "text" | "edge">[],
    printed: (line: string) => readonly string[] = () => [value],
    whole: (word: string, at: "start" | "end") => boolean = () => false,
  ): boolean => {
    let said = false;
    for (const { text, edge } of lines) {
      const row = scanTokens(text);
      for (const form of printed(text)) {
        const want = scanTokens(form);
        const at = want.length
          ? row.flatMap((_, i) => (want.every((word, k) => row[i + k] === word) ? [i] : []))
          : [];
        if (!at.length) continue;
        said = true;
        const reaches = (i: number) =>
          (i === 0 && (edge === "left" || edge === "both") && !whole(want[0]!, "start")) ||
          (i + want.length === row.length &&
            (edge === "right" || edge === "both") &&
            !whole(want.at(-1)!, "end"));
        if (!at.every(reaches)) return false;
      }
    }
    return said;
  };

  /**
   * Whether a part of a strength's row says a number the strength's line lacks: "LISINOPRIL 2.5" beside "LISINOPRIL
   * 25 MG". One the edge cut is no other number: a "2" that ends the part, a "5" that starts it.
   */
  const saysOtherNumber = (part: string, line: string) => {
    const [said, whole] = [scanTokens(part), scanTokens(line).filter(isNumber)];
    return said.some((word, i) => {
      if (!isNumber(word) || whole.includes(word)) return false;
      const cut =
        (i === said.length - 1 && whole.some((number) => number.startsWith(word))) ||
        (i === 0 && whole.some((number) => number.endsWith(word)));
      return !cut;
    });
  };

  /** Every name on the label: known, or read but not told. */
  const namesIn = (
    lines: readonly string[],
    { matchName, nearestNames }: LabelLists,
    torn: ReadonlySet<string>,
    lacking: ReadonlySet<string>,
    /** A maker's package (`isPackage`): no person's name is on it. */
    packaged = false,
  ) => {
    const known: string[] = [];
    const refused: string[] = [];
    let unsure = false;
    const unknown: string[] = [];
    const isName = isNameLine(matchName);
    for (let i = 0; i < lines.length;) {
      const line = lines[i]!;
      if (isName(line)) {
        const { text, cut, next } = nameFrom(lines, i, matchName, torn, lacking);
        // "HCL" at the end of one part of a row and the start of the next: not joined, so not whole.
        const twice = new Set(words(text)).size < words(text).length;
        const name = cut || twice ? null : matchName(text);
        if (name) known.push(name);
        else {
          refused.push(text);
          unsure ||= !torn.has(line);
        }
        i = next;
        continue;
      }
      // Read beside a strength but not known: shown as read. The line above may be a person's name, so it needs
      // to be near a medicine's.
      if (strengthIn(line) && !OTHER_LINE.test(line) && !DESCRIBES.test(line) && !PACKAGE_HOLDS.test(line)) {
        const all = nameOn(line, matchName).text;
        // A standard's mark is no word of a name: "EXAMPLOL CREAM USP 0.1%" names Examplol.
        const text = all
          .split(/\s+/)
          .filter((word) => !STANDARD.test(foldSearchText(word).replace(/[^a-z]/g, "")))
          .join(" ");
        const over = lines[i - 1] ?? "";
        // A package's contents row over it is no name either ("NET WT 30 G").
        const above =
          DESCRIBES.test(over) || OTHER_LINE.test(over) || PACKAGE_HOLDS.test(over)
            ? ""
            : nameOn(over, matchName).text;
        const goesOn = words(text).every(isNamePart);
        // The form on a row of its own ("CREAM USP, 0.1%") names nothing itself. On a maker's package the row over
        // it is the name (B-3785); on a pharmacy's label that row may be a person's, so it is left alone.
        const formRow =
          words(all).length > 0 && words(all).every((word) => STANDARD.test(word) || !!formOf(word));
        if (formRow) {
          const named = packaged && above ? matchName(above) : null;
          if (named) known.push(named);
          // A row with a plain word in it says something else: a warning, how to keep it ("FOR EXTERNAL USE ONLY").
          else if (
            packaged &&
            /\p{L}{3}/u.test(above) &&
            !words(foldSearchText(above)).some((word) => DIRECTIONS_WORDS.has(word) && !formOf(word))
          )
            unknown.push(above);
        } else if (goesOn && nearestNames(above).length) unknown.push(`${above} ${text}`.trim());
        else if (text) unknown.push(text);
      }
      i++;
    }
    return { known, refused, unknown, unsure };
  };

  /** A prescription's number, not a phone's. */
  const asRxNumber = (value: string) =>
    /^(?:[a-z]{1,3}-)?[a-z]?\d[\d-]{3,}\d$/i.test(value) && !PHONE_ONLY.test(value) ? value : null;

  /** A pharmacy says it is one. */
  const asPharmacy = (value: string) =>
    (PHARMACY.test(value) && !SENTENCE.test(value)) || isShop(value) ? value : null;

  /** Whether a line that names a prescriber holds the name: a patient's own line doesn't. */
  const saysPrescriber = (value: string, text: string) =>
    text
      .split("\n")
      .some(
        (line) =>
          isInText(value, line) &&
          (PRESCRIBER.test(line) || CREDENTIAL.test(line) || words(line).some(namesPeople)),
      );

  /** `seam`: a number the edge of view cut ends the first of the rows it was joined from: more of it may stand there. */
  type JoinedLine = ScanLine & { seam?: true };
  const cutAtRight = ({ edge }: ScanLine) => edge === "right" || edge === "both";

  /** Two rows as one, the second going on from the first: its start is the first's, its end the second's. */
  const joinedEdge = (first: ScanLine, second: ScanLine): Pick<ScanLine, "edge"> => ({
    edge: edgeOf(first.edge === "left" || first.edge === "both", cutAtRight(second)).edge,
  });

  /** A label's lines sorted into fields. `today`: "YYYY-MM-DD". */
  /**
   * The rows as printed before a narrow label wrapped them: a word broken with a hyphen is one word again, and a unit
   * that starts the row under a number that ends one is that number's. A part stays a part.
   */
  const unwrapped = (lines: readonly ScanLine[], matchName: LabelLists["matchName"]): JoinedLine[] => {
    const rows: JoinedLine[] = [];
    for (const line of lines) {
      const above = rows.at(-1);
      const [over, under] = [above?.text.trim() ?? "", line.text.trim()];
      const below =
        above &&
        (!above.box ||
          !line.box ||
          (line.box.y > above.box.y + above.box.height / 2 &&
            line.box.y - above.box.y < 2.5 * above.box.height));
      const broken = below ? /(\p{L}{2,})-$/u.exec(over)?.[1] : undefined;
      const first = /^\p{L}{2,}/u.exec(under)?.[0];
      let text: string | undefined;
      let seam = false;
      // "LISINO-" over "PRIL" is one word; "LOSARTAN-" over another name is two, and stays as printed.
      const word = broken && first ? broken + first : "";
      const known = (said: string) =>
        matchName(said) !== null ||
        DIRECTIONS_WORDS.has(said) ||
        isSaltOrSpelledRelease(said) ||
        !!formOf(said);
      if (word && known(word.toLowerCase())) text = over.slice(0, -1) + under;
      // Not under a part: the edge of view may have cut that number short.
      else if (below && !above?.part && /(?:^|\s)\d+(?:[.,]\d+)?$/.test(over) && UNIT_FIRST.test(under)) {
        text = `${over} ${under}`;
        seam = cutAtRight(above);
      }
      if (above && text !== undefined) {
        rows[rows.length - 1] = {
          ...above,
          text,
          ...((above.part || line.part) && { part: true as const }),
          ...(seam && { seam: true as const }),
          ...joinedEdge(above, line),
        };
        continue;
      }
      // A turning bottle scatters other rows between the two: the unit's row goes to the nearest row over it, in its
      // column and its print, that ends with a number ("LISINOPRIL 10" … "MG TABLET").
      const at =
        UNIT_FIRST.test(under) && line.box ? rows.map((row) => endsOver(row, line)).lastIndexOf(true) : -1;
      const row = rows[at];
      if (row)
        rows[at] = {
          ...row,
          text: `${row.text.trim()} ${under}`,
          ...(cutAtRight(row) && { seam: true as const }),
          ...joinedEdge(row, line),
        };
      else rows.push(line);
    }
    return rows;
  };

  /** Whether `row` ends with a number and stands just over `line`, in its column and about its print, whole. */
  const endsOver = (row: ScanLine, line: ScanLine) =>
    !!row.box &&
    !!line.box &&
    !row.part &&
    /\p{L}.*\s\d+(?:[.,]\d+)?$/u.test(row.text.trim()) &&
    line.box.y > row.box.y + row.box.height / 2 &&
    line.box.y - row.box.y < 2.5 * row.box.height &&
    inColumn(row, line) &&
    Math.min(row.box.height, line.box.height) >= 0.6 * Math.max(row.box.height, line.box.height);

  /** A place's row, not a medicine's: a phone, a state and its ZIP, or two words after a strength that say nothing of one. */
  /**
   * A town and its state before a number ("Anytown NC 27…"), but a state's letters that are a release's ("LA"), and
   * never letters a hyphen joins to a name.
   */
  const STATE_CODES =
    "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(
      " ",
    );
  const STATES = new Set(STATE_CODES.map((code) => code.toLowerCase()));
  const STATE_ROW = new RegExp(`\\p{L}{3,},?\\s+(?:${STATE_CODES.join("|")})\\s+\\d`, "u");
  /** A street's row: a number, a name, a street's word. */
  const STREET_ROW = new RegExp(`^\\W*\\d+\\s+\\p{L}[\\p{L}\\s.]*\\b${any(W.streets)}\\b`, "iu");
  const isPlaceRow = (line: string, isName: (line: string) => boolean) => {
    if (isName(line)) return false;
    if (
      PHONE.test(line) ||
      /\b\p{Lu}{2}\W+\d{5}\b/u.test(line) ||
      STATE_ROW.test(line) ||
      STREET_ROW.test(line)
    )
      return true;
    const strength = strengthIn(line);
    if (!strength || strength === "open" || /\p{L}/u.test(line.slice(0, strength.at))) return false;
    const strange = words(line.slice(strength.end)).filter(
      (word) => /^\p{L}+$/u.test(word) && !formOf(word) && !isNamePart(word) && !DIRECTIONS_WORDS.has(word),
    );
    return strange.length >= 2;
  };

  /** A word joined twice is said once. */
  const once = (text: string) =>
    text
      .split(/\s+/)
      .filter((word, i, all) => word.toLowerCase() !== all[i - 1]?.toLowerCase())
      .join(" ");
  /** A medicine's row that lost its unit to the edge of view ("LISINOPRIL 10 M") still starts with its name. */
  const lead = (line: string) => once(/^[^\d]*/.exec(withoutTitle(line).replace(NAME_LABEL, ""))![0].trim());

  /** The label's rows as the reader takes them (`printed`: each before another name was taken out), and its directions. */
  const labelRows = (seen: readonly ScanLine[], matchName: LabelLists["matchName"], fillFirst: boolean) => {
    const label = unwrapped(seen, matchName);
    const texts = withoutOtherNames(label.map((line) => line.text));
    const lines = label.map((line, i) => ({ ...line, text: texts[i]! }));
    const isName = isNameLine(matchName);
    const sure = directionsIn(lines, isName);
    const best = fillFirst ? bestDirections(lines, isName) : sure;
    // The careful reading stops before a row another field's words run into; the best one takes that row's start too.
    const directions =
      !sure.answer.value || (best.answer.value ?? "").length > sure.answer.value.length ? best : sure;
    return { lines, printed: label.map((line) => line.text), isName, best, directions };
  };

  /** The most rows one value is shown as read from, its directions aside: with more, which it was can't be said. */
  const MOST_ROWS = 2;

  /**
   * The printed rows each value was read from, for the person to compare it with: only rows that give that very
   * value to that field's own reader, so a row that fed nothing (the patient's name) is in none. A value no row
   * gives now (a barcode's, one read before the label was turned), or that more than two give, has none.
   */
  function labelLines(
    seen: readonly ScanLine[],
    { matchName, nearName }: LabelLists,
    today: string,
    values: Partial<Record<LabelField, string>>,
    fillFirst: boolean = FILL_FIRST,
  ): Partial<Record<LabelField, readonly string[]>> {
    const { lines, printed, isName, directions } = labelRows(seen, matchName, fillFirst);
    const restAt = lines.flatMap((line, i) => (directions.lines.has(line) ? [] : [i]));
    const rest = restAt.map((i) => lines[i]!.text);
    const restRows = restAt.map((i) => lines[i]!);
    const first = (...ways: (() => readonly number[])[]) => {
      for (const way of ways) {
        const rows = way();
        if (rows.length) return rows;
      }
      return [];
    };
    const holds = (line: string, value: string) =>
      ` ${words(line).join(" ")} `.includes(` ${words(value).join(" ")} `) && words(value).length > 0;
    const named = (value: string) =>
      rest.flatMap((line, i) =>
        holds(line, value) || matchName(lead(line)) === value || nearName?.(lead(line)) === value ? [i] : [],
      );
    const pairs = (found: readonly { value: string; at: readonly number[] }[], value: string) =>
      found.find((one) => one.value === value)?.at ?? [];
    const readers: { [Key in LabelField]?: (value: string) => readonly number[] } = {
      name: named,
      nameRead: named,
      strength: (value) =>
        rest.flatMap((line, i) => {
          const found = isPlaceRow(line, isName) ? null : strengthIn(line);
          return found && found !== "open" && found.text === value ? [i] : [];
        }),
      form: (value) => {
        const rows = saying(rest.map(formIn), value);
        // The medicine's own row before a warning that names a form too.
        const own = rows.filter((i) => isName(rest[i]!) || !!strengthIn(rest[i]!));
        return own.length ? own : rows;
      },
      quantity: (value) => countWays("quantity", restRows, value).find((rows) => rows.length) ?? [],
      refillsLeft: (value) => countWays("refillsLeft", restRows, value).find((rows) => rows.length) ?? [],
      rxNumber: (value) =>
        first(
          () => besideAt(restRows, RX, value, RX_ALONE),
          () =>
            saying(
              rest.map((line) => RX_MISREAD.exec(line)?.[1]),
              value,
            ),
          () =>
            saying(
              rest.map((line) => NUMBERED.exec(line)?.[1]),
              value,
            ),
        ),
      lastFilledOn: (value) => {
        const dates = fillDateIn(restRows, today);
        return first(
          () => dates.found.flatMap((found, i) => (found === value ? [dates.rows[i]!] : [])),
          () =>
            rest
              .flatMap((line, i) => (line.includes(value) && !NOT_FILLED.test(line) ? [i] : []))
              .slice(0, 1),
        );
      },
      prescriberName: (value) =>
        first(
          () => pairs(wrappedPrescribers(restRows), value),
          () => saying(prescribersIn(rest), value),
          () =>
            saying(
              rest.map((line) => shortPrescribers([line])[0]),
              value,
            ),
        ),
      pharmacyName: (value) =>
        first(
          () => pairs(housePharmacies(restRows), value),
          () => saying(pharmaciesIn(rest), value),
          () => pairs(wrappedPharmacies(restRows), value),
          () => saying(shopsIn(rest, matchName), value),
        ),
    };
    const from: Partial<Record<LabelField, readonly string[]>> = {};
    for (const [key, value] of Object.entries(values) as [LabelField, string][]) {
      if (!value) continue;
      if (key === "directions") {
        const rows = lines.flatMap((line, i) => (directions.lines.has(line) ? [printed[i]!] : []));
        if (directions.answer.value === value && rows.length) from[key] = rows;
        continue;
      }
      const at = [...(readers[key]?.(value) ?? [])].sort((a, b) => a - b);
      const shown = [...new Set(at.map((i) => printed[restAt[i]!] ?? ""))].filter((row) => row.trim());
      if (shown.length && shown.length <= MOST_ROWS) from[key] = shown;
    }
    return from;
  }

  /** A word that limits directions, which no schedule may be proposed past. */
  const LIMITS = new RegExp(`^${any(W.limits)}$`);

  function readLabel(
    seen: readonly ScanLine[],
    { matchName, nearestNames, nearName }: LabelLists,
    today: string,
    fillFirst: boolean = FILL_FIRST,
  ): Record<LabelField, Answer> {
    const { lines, isName, best, directions } = labelRows(seen, matchName, fillFirst);
    // The careful reading of the same words knows no doubt: the best one's stands.
    const told = best.answer.value === directions.answer.value ? best.answer : directions.answer;
    // Sure of their end only by what stands after it: a row among theirs or under their last, in their print, that is
    // no other field's and went unread, may be the rest of them ("AND BED", "A WE"), whichever reading stopped at it.
    const unread = directions.own.flatMap((own): readonly ScanLine[] => {
      // Their own rows only: a sticker's "TAKE WITH FOOD" lower down is a run too, and no row of these.
      const theirs = lines.filter((line) => own.includes(line));
      const [first, last] = [theirs[0], theirs.at(-1)];
      if (!first || !last) return [];
      // Their print is their tallest row's: the last may be a note in small print, with a cut row still under it.
      const print = Math.max(0, ...theirs.map((line) => line.box?.height ?? 0));
      const said = directions.answer.value ?? "";
      return lines.filter((line, at) => {
        if (directions.lines.has(line) || stopsDirections(line.text, isName)) return false;
        if (saysAgain(said, line.text) || SHORT_FIELD.test(line.text)) return false;
        // Theirs by its words: each a plain one or its plural, a number ("X7"), a piece of a plain one ("A WE").
        const theirWord = (word: string) =>
          !strange(word) ||
          pieceOfPlain(word) ||
          /^x\d+$/.test(word) ||
          // A word that limits them, which no schedule may be proposed past: the row is theirs all the more.
          LIMITS.test(word) ||
          (word.endsWith("s") && DIRECTIONS_WORDS.has(word.slice(0, -1)));
        if (!words(line.text).every(theirWord)) return false;
        if (!first.box || !last.box || !line.box)
          return at > lines.indexOf(first) && at <= lines.indexOf(last) + 1;
        const [under, edge] = [last.box, line.box];
        // A note in small print that was passed over between them takes its own height of the way.
        const between = lines
          .filter(
            (note) =>
              !!note.box &&
              note !== line &&
              !own.includes(note) &&
              note.box.height < 0.75 * print &&
              note.box.y > under.y &&
              note.box.y < edge.y,
          )
          .reduce((sum, note) => sum + note.box!.height, 0);
        // Right under their last row, from its left edge, in their print: a time grid's word or a stray piece of
        // another row stands elsewhere.
        return (
          !TIME_GRID.test(line.text) &&
          edge.height >= 0.6 * print &&
          edge.y > under.y &&
          edge.y - under.y - between <= 1.8 * print &&
          Math.abs(edge.x - under.x) <= 1.5 * print
        );
      });
    });
    const restLines = lines.filter((line) => !directions.lines.has(line));
    const rest = restLines.map((line) => line.text);

    // Parts of a row the camera didn't join, or two readings of one.
    const torn = new Set(lines.filter((line) => isTorn(line, lines)).map((line) => line.text));
    /**
     * A name or a date in a torn part may be only a part of one. Empty, not unsure: the rest of the row may still come,
     * and one that ticked but is said no more is dropped at the end.
     */
    const unlessTorn = (read: (some: readonly string[]) => Answer): Answer => {
      const answer = read(rest);
      return answer.value && rest.some((line) => torn.has(line) && line.includes(answer.value!))
        ? {}
        : answer;
    };
    // A strength that starts a torn part may have lost its first digits.
    const stacked = new Set(
      lines
        .filter((line) => lines.some((other) => other !== line && onTop(other, line)))
        .map((line) => line.text),
    );
    const drugs = rest.flatMap((line) => {
      const read = strengthIn(line);
      // Two readings in one place can't be told; a part whose row may still come whole is only not yet read.
      const lost = stacked.has(line) ? "open" : "cut";
      const strength = read && read !== "open" && read.at === 0 && torn.has(line) ? lost : read;
      // "OMEPRAZOLE DR 20 MG" is no doctor's line. An address misread into a number and a unit is no strength.
      return strength && (isName(line) || !OTHER_LINE.test(line)) && !isPlaceRow(line, isName)
        ? [{ line, strength }]
        : [];
    });
    // Another part of a strength's row may say its number another way, with no unit to be read by.
    const drugRows = lines.filter((line) => drugs.some((drug) => drug.line === line.text));
    const otherNumber = lines.some(
      (part) =>
        isTorn(part, lines) &&
        drugRows.some((row) => row !== part && inRow(row, part) && saysOtherNumber(part.text, row.text)),
    );
    /**
     * The one count or number found. When one of them starts or ends a part of a row, nothing: the edge may have cut
     * it, the rest may still come, and the others can't be the only ones.
     */
    const uncut = (found: readonly (string | undefined)[]): Answer => {
      const cut = found.some((value, i) => {
        if (!value) return false;
        const from = scanTokens(rest[i]!).some((word) => Number(word) === Number(value) || word === value)
          ? rest[i]!
          : (rest[i + 1] ?? "");
        return torn.has(from) && atAnEnd(from, value);
      });
      return cut ? {} : only(found);
    };
    const names = namesIn(
      rest.filter((line) => line.trim()),
      { matchName, nearestNames },
      torn,
      new Set(lines.filter((line) => mayLackName(line, lines)).map((line) => line.text)),
      lines.some((line) => isPackage(line.text)),
    );
    // Unsure, not only empty: a shorter name may have ticked before the rest of it came into view.
    // Empty while a part of its row may still come.
    const name: Answer = names.unsure ? { unsure: true } : names.refused.length ? {} : only(names.known);
    const asRead = names.refused.length ? names.refused : name.value || name.unsure ? [] : names.unknown;
    const drugLines = [...drugs.map(({ line }) => line), ...rest.filter((line) => isName(line))];
    const forms = drugLines.map(formIn);
    const quantities = beside(restLines, QUANTITY, COUNT_ALONE).map(countShaped);
    /** Whether every row that gives this count has it in a doubtful print (`isOdd`). */
    const oddly = (key: "quantity" | "refillsLeft", value: string) => {
      const rows = countWays(key, restLines, value).find((some) => some.length) ?? [];
      const said = rows.filter((i) => countAt(key, rest[i]!) !== null || /^\s*\d/.test(rest[i]!));
      return said.length > 0 && said.every((i) => isOdd(key, rest[i]!));
    };
    const unlessOdd = (key: "quantity" | "refillsLeft", answer: Answer): Answer =>
      answer.value && oddly(key, answer.value) ? { unsure: true } : answer;
    const careful: Record<LabelField, Answer> = {
      name,
      nameRead: only(asRead.filter((text) => /\p{L}{3}/u.test(text))),
      strength:
        otherNumber || drugs.some(({ strength }) => strength === "open")
          ? { unsure: true }
          : drugs.some(({ strength }) => strength === "cut")
            ? {}
            : only(drugs.map(({ strength }) => (typeof strength === "string" ? undefined : strength.text))),
      form: forms.some(Boolean)
        ? only(forms)
        : {
            value: drugLines.some((line) => words(line).some(formOf))
              ? undefined
              : formIn(directions.answer.value ?? ""),
          },
      directions: directions.answer,
      // A comma in it is a thousand's or a decimal's, by the country: never ticked.
      quantity: quantities.some((value) => value?.includes(","))
        ? { unsure: true }
        : unlessOdd("quantity", uncut(quantities)),
      refillsLeft: rest.some(refillsTwice)
        ? { unsure: true }
        : unlessOdd("refillsLeft", uncut(refillsIn(restLines))),
      rxNumber: uncut(beside(restLines, RX, RX_ALONE).map(rxShaped)),
      lastFilledOn: unlessTorn(() => fillDateIn(restLines, today).answer),
      prescriberName: unlessTorn(prescriberIn),
      pharmacyName: unlessTorn(pharmacyIn),
    };
    if (!fillFirst) return careful;

    // Fill first: where the careful reading holds a field back, the first value found stands, whatever is in doubt.
    const first = (found: readonly (string | undefined)[]) => found.find(Boolean);
    /**
     * Of the values the rows give, the one seen longest, the first among equals: a row misread for a moment gives way
     * at once to the clean reading of it, and a late misreading never displaces a value seen all along.
     */
    const longest = (found: readonly (string | undefined)[], rows?: readonly number[]) => {
      const seenFor = new Map<string, number>();
      found.forEach((value, i) => {
        if (value) seenFor.set(value, (seenFor.get(value) ?? 0) + (restLines[rows?.[i] ?? i]?.held ?? 1));
      });
      return [...seenFor].reduce<[string, number] | undefined>(
        (a, b) => (a && a[1] >= b[1] ? a : b),
        undefined,
      )?.[0];
    };
    const fillDates = fillDateIn(restLines, today);
    const refills = refillsIn(restLines);
    const saysLeft = refills.map((count, i) => leftIn(rest[i]!, count));
    // What is left, before what was allowed; and in doubt beside it (B-4261).
    const leftCounts = refills.map((count, i) => (saysLeft[i] === "count" ? count : undefined));
    const left = longest(leftCounts);
    const leftOpen = !left && saysLeft.includes("open");
    // A count called authorized, total or original is never what is left: shown only where nothing else says, and asked.
    const allowedOnly =
      !left && refills.some(Boolean) && refills.every((count, i) => !count || SAYS_ALLOWED.test(rest[i]!));
    // The strength on the name's row first, then one on a row that says only a medicine, then any other; within
    // each, the row seen longest. Never one from a place's row.
    const heldFor = (text: string) =>
      Math.max(0, ...restLines.map((line) => (line.text === text ? (line.held ?? 0) : 0)));
    const named = (line: string) => {
      const found = strengthIn(line);
      if (!found || found === "open") return false;
      // A name before it, or the release a wrapped name ends with: "ER 25 MG".
      const before = words(line.slice(0, found.at));
      if (/\p{L}{3}/u.test(line.slice(0, found.at)) || (before.length > 0 && before.every(isNamePart)))
        return true;
      // A strength with a word at most on each side is a medicine's row misread ("FR 25 MG TABLFT"), no sentence.
      return before.length <= 1 && words(line.slice(found.end)).length === 1;
    };
    const rank = (line: string) =>
      isName(line) || nearName?.(lead(line)) ? 2 : isDrugLine(line) || named(line) ? 1 : 0;
    const anyStrength = [...drugs.map(({ line }) => line), ...rest.filter((line) => !OTHER_LINE.test(line))]
      .filter(
        (line, i, all) => all.indexOf(line) === i && !isPlaceRow(line, isName) && !PACKAGE_HOLDS.test(line),
      )
      .sort((a, b) => rank(b) - rank(a) || heldFor(b) - heldFor(a))
      .map(strengthIn)
      .flatMap((found) => (found && found !== "open" ? [found.text] : []));
    const nameRows = restLines.filter(
      (line) => !OTHER_LINE.test(line.text) && !DESCRIBES.test(line.text) && !PACKAGE_HOLDS.test(line.text),
    );
    const leading = nameRows.map((line) => matchName(lead(line.text)) ?? undefined);
    // A name's row cut by the edge of view or read a letter off, the longest seen first: the name shows before its
    // row is read whole, and the whole row's name then stands.
    const nearly = [...nameRows]
      .sort((a, b) => (b.held ?? 0) - (a.held ?? 0))
      .map((line) =>
        words(lead(line.text)).length <= 3 ? (nearName?.(lead(line.text)) ?? undefined) : undefined,
      );
    // Of two listed names, the one in the larger print: a label notes a brand in small print beside its warnings.
    const printOf = (name: string) =>
      Math.max(
        0,
        ...restLines.map((line) => (matchName(lead(line.text)) === name ? (line.box?.height ?? 0) : 0)),
      );
    const listed = [...names.known, ...leading.flatMap((name) => name ?? [])];
    const anyName = first([
      ...[...names.known, ...names.refused.flatMap((text) => matchName(once(text)) ?? [])].sort(
        (a, b) => printOf(b) - printOf(a),
      ),
      ...leading,
      // Last, a name read a letter or two off, when only one listed medicine is that near.
      ...[...names.refused, ...names.unknown].map((text) => nearName?.(once(text)) ?? undefined),
      ...nearly,
    ]);
    // Sure of a strength only by a sign that its row is the medicine's: the name's row, a word of the name before
    // it, a release alone before it ("ER 25 MG"), or nothing with it but a form, maybe a letter off ("25 MG TABLFT").
    // Any other row's may be another number ("Anytown 27 g", "27 G Anytown"): filled, and in doubt.
    // With no listed name, the row the name was read from is the medicine's, and that name shows as read, not sure:
    // unless another row may be the name as well ("EXAMPLOL HCL" over "ANYTOWN 27 G"), or the label's strengths differ.
    const read: readonly string[] = words(
      [...names.refused, ...names.unknown].find((one) => /\p{L}{3}/u.test(one)) ?? "",
    );
    // A row that may be the name instead: it starts with a word of five letters or more that is no plain one, no
    // form, no part of a name and not the name read, whatever stands after it ("EXAMPLOL TABLET USP", "EXAMPLOL-HCTZ",
    // "EXAMPLOL 5 M"). Never another field's row, a place's, or what the pill looks like.
    const unknown = (word: string | undefined) =>
      !!word &&
      /^\p{L}{5,}$/u.test(word) &&
      !DIRECTIONS_WORDS.has(word) &&
      !formOf(word) &&
      !isNamePart(word) &&
      !read.includes(word);
    const rival = rest.some(
      (line) =>
        words(line).length <= 4 &&
        !isOther(line) &&
        !PHONE.test(line) &&
        !HAS_DATE.test(line) &&
        !DESCRIBES.test(line) &&
        !isPlaceRow(line, isName) &&
        unknown(words(line)[0]),
    );
    const strengths = new Set(
      rest
        .filter((line) => !isPlaceRow(line, isName))
        .map(strengthIn)
        .flatMap((found) => (found && found !== "open" ? [found.text] : [])),
    );
    const readName: readonly string[] = anyName ? words(anyName) : rival || strengths.size > 1 ? [] : read;
    const nearForm = (word: string) =>
      !!formOf(word) ||
      (word.length >= 4 &&
        Object.keys(FORM_WORDS).some(
          (form) => form.length >= 5 && lettersApart(word, form, 2) <= (word.length >= 6 ? 2 : 1),
        ));
    // A word of the name, or one read a letter or two off it.
    const ofName = (word: string) =>
      word.length >= 3 &&
      (readName.includes(word) ||
        (word.length >= 5 && readName.some((part) => part.length >= 5 && lettersApart(word, part, 2) <= 2)));
    const sureOf = (line: string) => {
      if (rank(line) === 2 || !!matchName(lead(line))) return true;
      const found = strengthIn(line);
      if (!found || found === "open") return false;
      const [before, after] = [words(line.slice(0, found.at)), words(line.slice(found.end))];
      if (before.some(ofName)) return true;
      // A release alone before it, or two letters read off one beside a form ("FR 25 MG TABLFT"), never a state's.
      const off = before.length === 1 && before[0].length === 2 && after.length > 0 && !STATES.has(before[0]);
      // "LA" alone is Louisiana's as well as a release's: never sure by it.
      const release = (before.every(isNamePart) && !(before.length === 1 && before[0] === "la")) || off;
      if (
        release &&
        after.every((word) => nearForm(word) || isNamePart(word)) &&
        before.length + after.length > 0
      )
        return true;
      // Or its form right after it, whatever stands before: "… MONO-MACRO 100 MG CAP", "250 mg/5 mL Oral Solution",
      // "1 G POWDER PACKET". A town's "27 G" has no form after it (B-3721).
      const next = after.slice(0, 3);
      return (
        next.some((word) => !!formOf(word)) &&
        next.every((word) => !!formOf(word) || FORM_LEADS.has(word) || isNamePart(word))
      );
    };
    const fromDrugRow = rest
      .filter((line) => !isPlaceRow(line, isName) && !PACKAGE_HOLDS.test(line) && sureOf(line))
      .map(strengthIn)
      .flatMap((found) => (found && found !== "open" ? [found.text] : []));
    const namedDate = longest(fillDates.found, fillDates.rows);
    // Read whole off the label, not taken from a name a letter or two off.
    const wholeNames = new Set([
      ...names.known,
      ...names.refused.flatMap((text) => matchName(once(text)) ?? []),
      ...leading.flatMap((one) => one ?? []),
    ]);
    // A name whose "LA" stands only alone before a number no form follows ("LISINOPRIL" over "LA 27 G"): the two
    // letters are Louisiana's as much as a release's, so the name is asked about, as its strength is (B-3575).
    const stateRelease = (name: string) => {
      // Only where the letters may be a release: opening or ending a row, or before a number ("POR LA BOCA" is
      // neither), and never on a place's own row ("ANYTOWN LA 70112", B-3964).
      const rows = rest.filter((line) => {
        const said = words(line);
        return (
          (said[0] === "la" || said.at(-1) === "la" || /\bla\s+\d/i.test(line)) && !isPlaceRow(line, isName)
        );
      });
      return (
        /\sLA$/.test(name) &&
        rows.length > 0 &&
        rows.every((line) => {
          const found = strengthIn(line);
          if (!found || found === "open") return false;
          const before = words(line.slice(0, found.at));
          return before.length === 1 && before[0] === "la" && !sureOf(line);
        })
      );
    };
    // A release is the name's own only on a row that says something else of the medicine too. Alone on its row it may
    // be a doctor's title, Spanish's article or the end of a name the camera cut ("PARK" and "ER"): asked about.
    const looseRelease = (name: string) => {
      const releases = words(name).filter(isRelease);
      // A row of the medicine's: its name, its strength, or only its form and such words.
      const drugRow = (line: string) =>
        isName(line) || (!!strengthIn(line) && (words(line).some(formOf) || !isPlaceRow(line, isName)));
      // The row under the name, with more on it than the name goes on to: "ER TABLET EXAMPLOR LABS".
      const opensWithRelease = (line: string) => {
        const [one = "", two = ""] = words(withoutTitle(line)).filter(
          (word) => !/^\d/.test(word) && !ofItsUse(word),
        );
        return (isRelease(one) && !!formOf(two)) || (!!formOf(one) && isRelease(two));
      };
      // Or a release anywhere on it, right beside a form's word or after how long it lasts: "FILM-COATED ER TABLET",
      // "24 HR LA". Spanish's article stands by a form's word too, and has its own rule (`leavesLa`).
      const releaseByForm = (line: string) => {
        const said = words(withoutTitle(line));
        return (
          !isPlaceRow(line, isName) &&
          said.some((word, at) => {
            const [last = "", next = ""] = [said[at - 1], said[at + 1]];
            return (
              isRelease(word) && (ofItsUse(last) || (word !== "la" && (!!formOf(last) || !!formOf(next))))
            );
          })
        );
      };
      const own = (line: string, release: string) =>
        words(nameOn(line, matchName).text).some((word) => word === release) &&
        !(release === "la" && mayBeArticle(line)) &&
        !words(line).every(isRelease) &&
        (drugRow(line) || words(line).every((word) => isNamePart(word) || !!formOf(word)));
      // Read without a "LA" that a row of the medicine's may print as its release.
      const lost =
        !releases.includes("la") &&
        rest.some((line) =>
          isName(line)
            ? leavesLa(line, false)
            : strengthIn(line)
              ? !isPlaceRow(line, isName) &&
                (words(line).some(formOf) ? leavesLa(line, false) : mayBeArticle(line))
              : words(line).some(formOf) && leavesLa(line, true),
        );
      if (lost) return true;
      return releases.length
        ? releases.some((release) => !rest.some((line) => own(line, release)))
        : rest.some(
            (line, i) =>
              opensWithRelease(line) ||
              releaseByForm(line) ||
              // A "Dr." alone under the medicine's row, its surname unread or on a piece of its own.
              (/^\W*dr\W*$/i.test(line) && i > 0 && drugRow(rest[i - 1]!)) ||
              ((isName(line) || !!strengthIn(line) || words(line).some(formOf)) &&
                nameOn(line, matchName).loose),
          );
    };
    const placeUnder = (shop: string) =>
      restLines.some((row, i) => {
        if (!row.text.includes(shop)) return false;
        const place = (line: ScanLine | undefined) =>
          !!line && !isShop(line.text) && isPlaceRow(line.text, isName) && !strengthIn(line.text);
        if (!row.box) return place(restLines[i + 1]);
        const { y, height } = row.box;
        return restLines.some(
          (line) =>
            !!line.box &&
            line.box.y - y > 0.4 * Math.max(height, line.box.height) &&
            line.box.y - y < 3 * Math.max(height, line.box.height) &&
            place(line),
        );
      });
    const found: Record<LabelField, string | undefined> = {
      name: anyName,
      nameRead: anyName
        ? undefined
        : first([...names.refused, ...names.unknown].filter((text) => /\p{L}{3}/u.test(text))),
      strength: anyStrength[0],
      form: first(forms) ?? first(rest.map(formIn)) ?? formIn(directions.answer.value ?? ""),
      directions: directions.answer.value,
      quantity:
        wholeCount(longest(quantities)) ??
        longest(rest.map((line) => QUANTITY_OF.exec(line)?.[1])) ??
        longest(rest.map(countSigned)),
      // What a row says is left, before what was allowed.
      refillsLeft: longest(leftCounts) ?? longest(refills),
      rxNumber:
        longest(rxNumbers(restLines)) ??
        longest(rest.map((line) => RX_MISREAD.exec(line)?.[1])) ??
        longest(rest.map((line) => NUMBERED.exec(line)?.[1])),
      lastFilledOn: namedDate ?? anyDateIn(restLines, today),
      prescriberName:
        longest(prescribersIn(rest)) ?? longest(rest.map((line) => shortPrescribers([line])[0])),
      pharmacyName:
        longest(pharmaciesIn(rest)) ??
        wrappedPharmacies(restLines)[0]?.value ??
        longest(shopsIn(rest, matchName)),
    };
    // A weight alone on a row is how much was given, where the strength is known to be another and the form isn't counted.
    const given = found.strength && found.form && !/^(?:tablet|capsule)$/.test(found.form) && !found.quantity;
    if (given)
      found.quantity = first(
        rest.flatMap((line) => {
          const weight = WEIGHT_ALONE.exec(line)?.[1];
          return weight && scanTokens(line).join(" ") !== scanTokens(found.strength ?? "").join(" ")
            ? [weight]
            : [];
        }),
      );
    // A value read off the edge of view is marked too, whatever its field: more of it may stand beyond the edge,
    // and a turn shows it. Directions have their own rules for a cut row, and a form's word is known whole or not
    // at all.
    const marked = ([key, answer]: [LabelField, Answer]): [LabelField, Answer] => {
      const { value } = answer;
      if (!value || key === "directions" || key === "form") return [key, answer];
      // A day is the same day however a row prints it.
      const days = (line: string) =>
        [...line.matchAll(DATE)]
          .map((match) => match[0])
          .filter((day) => printedDay(day) === printedDay(value));
      // A strength is the same however a row spells its unit ("µg" for "mcg").
      const strengths = (line: string) => {
        const found = strengthIn(line);
        return found && found !== "open" && found.text === value
          ? [line.slice(found.at, found.end)]
          : [value];
      };
      // A count of refills is the same with a zero before it ("02").
      const counts = (line: string) => {
        const said = refillsSaid(line);
        if (said && /^\d/.test(said)) return [said];
        const same = scanTokens(line).filter((word) => /^\d+$/.test(word) && Number(word) === Number(value));
        return same.length ? [...new Set(same)] : [value];
      };
      const printed = {
        ...(printedDay(value) && { lastFilledOn: days }),
        strength: strengths,
        refillsLeft: counts,
      }[key as string];
      const offIn = (rows: readonly ScanLine[]) =>
        offEdge(value, rows, printed, (word, at) => knowsLabelWord(word, at, matchName));
      // Which rows say it, and so may say it whole.
      let rows: readonly JoinedLine[] = lines;
      let seam = false;
      if (key === "quantity" || key === "refillsLeft") {
        // A small count is said by other fields' rows too: only one that gives it to this field read it whole.
        const own = new Set(countWays(key, restLines, value).flat());
        for (const label of labelsOver(key, restLines, value)) own.delete(label);
        if (own.size)
          rows = restLines
            .filter((_, i) => own.has(i))
            .map((line) => ({ ...line, text: ownCount(key, line.text) }));
      } else if (key === "strength") {
        // A number cut where its row ends, its unit on the row under it: more of it may stand at the seam, unless
        // another row says it.
        const says = ({ text }: ScanLine) => {
          const found = strengthIn(text);
          return !!found && found !== "open" && found.text === value;
        };
        rows = lines.filter((line) => !(line.seam && says(line)));
        seam = rows.length < lines.length && !rows.some(says);
      } else if (key === "prescriberName" || key === "pharmacyName") {
        // A name wrapped over two rows is whole in neither: it starts where the first does and ends with the second.
        const pairs =
          key === "prescriberName"
            ? wrappedPrescribers(restLines)
            : [...housePharmacies(restLines), ...wrappedPharmacies(restLines)];
        rows = [
          ...lines,
          ...pairs
            .filter((pair) => pair.value === value)
            .map(({ at: [first, second] }) => ({
              text: `${restLines[first!]!.text} ${restLines[second!]!.text}`,
              ...joinedEdge(restLines[first!]!, restLines[second!]!),
            })),
        ];
      }
      const off = seam || offIn(rows);
      return [key, off ? { ...answer, edge: true } : answer];
    };
    const filled = (Object.keys(careful) as LabelField[]).map((key): [LabelField, Answer] => {
      // A name read whole wins over what was only read; what was read shows only when there is no name.
      if (key === "nameRead")
        return [
          key,
          {
            value: careful.name.value || found.name ? undefined : (careful.nameRead.value ?? found.nameRead),
          },
        ];
      // A prescriber's row that goes on under itself is more of the name than the row alone.
      if (key === "prescriberName")
        return [key, { value: wrappedPrescribers(restLines)[0]?.value ?? careful[key].value ?? found[key] }];
      // A house's own pharmacy is both its rows, whichever reading found the second.
      const house = key === "pharmacyName" && fillFirst ? housePharmacies(restLines)[0]?.value : undefined;
      if (house) return [key, { value: house }];
      // A brand noted in small print never stands over the name in the label's large print.
      const [small, large] = [printOf(careful.name.value ?? ""), Math.max(0, ...listed.map(printOf))];
      if (key === "name" && small > 0 && large > small)
        return [key, { value: listed.find((name) => printOf(name) === large) }];
      const value = key === "refillsLeft" && left ? left : (careful[key].value ?? found[key]);
      // Filled as read, and marked: a wrong direction must not stand as sure.
      const doubt =
        (key === "directions" &&
          !!value &&
          (!!told.doubt || unread.length > 0 || directionsInDoubt(value))) ||
        // A strength from a row that is neither the name's nor a medicine's own may be another number.
        (key === "strength" && !!value && !fromDrugRow.includes(value)) ||
        // What is guessed is marked (B-3673): a name a letter off, a count the label says twice, with a comma or
        // with a letter in it, a date no word names, and one a label in Spanish may say day first.
        (key === "name" && !!value && !careful.name.value && !wholeNames.has(value)) ||
        (key === "name" && !!value && (stateRelease(value) || looseRelease(value))) ||
        (key === "quantity" &&
          !!value &&
          (quantities.some((one) => one?.includes(",")) ||
            new Set(quantities.filter(Boolean)).size > 1 ||
            oddly("quantity", value))) ||
        (key === "refillsLeft" &&
          !!value &&
          (new Set(refills.filter(Boolean)).size > 1 ||
            rest.some(refillsTwice) ||
            leftOpen ||
            allowedOnly ||
            Number(value) > MOST_REFILLS ||
            oddly("refillsLeft", value))) ||
        // A shop no row calls a pharmacy: a warning's row misread says "drug" after a word too.
        // With its address or phone on the row under it, it is the label's shop (B-3721).
        (key === "pharmacyName" && !!value && !PHARMACY.test(value) && !placeUnder(value)) ||
        // A prescription's number in a phone's shape, though right after its heading.
        // "660-1842" there is the prescription's (B-3721).
        (key === "rxNumber" && !!value && PHONE_WHOLE.test(value)) ||
        // Nor one that names nobody ("OUTPATIENT PHARMACY") with no house over it: which pharmacy, it can't say.
        (key === "pharmacyName" && !!value && fillFirst && namesNoOne(value)) ||
        (key === "lastFilledOn" &&
          !!value &&
          ((!careful.lastFilledOn.value && !namedDate) ||
            (EITHER_WAY.test(value) && rest.some((line) => DAY_FIRST_LABEL.test(line)))));
      const cut =
        key === "directions" &&
        !!value &&
        (!!told.cut || unread.some((line) => words(line.text).some(cutShort)) || directionsCut(value));
      const guess = key === "pharmacyName" && !!value && !PHARMACY.test(value);
      const asks =
        (key === "name" && !!value && looseRelease(value)) || (key === "refillsLeft" && !!value && leftOpen);
      return [
        key,
        {
          value,
          ...(doubt && { doubt: true as const }),
          ...(cut && { cut: true as const }),
          ...(guess && { guess: true as const }),
          ...(asks && { asks: true as const }),
          ...(key === "refillsLeft" && !!left && value === left && { beats: true as const }),
        },
      ];
    });
    return Object.fromEntries(filled.map(marked)) as Record<LabelField, Answer>;
  }

  return {
    knowsLabelWord,
    saysStrength,
    asStrength,
    strengthIn,
    formOf,
    asForm,
    saysForm,
    saysRefills,
    directionsEnd,
    startsDirections,
    isOtherField,
    asDirections,
    saysDirections,
    directionsInDoubt,
    printedDay,
    isNameLine,
    offEdge,
    asRxNumber,
    asPharmacy,
    saysPrescriber,
    labelLines,
    readLabel,
  };
};

/** A reader's rules. */
export type LabelRules = ReturnType<typeof rulesOf>;

const made = new Map<string, LabelRules>();
/**
 * The rules for a setting's languages, one set kept per choice; with none, every language's, which the list's and
 * the lab's readers read by.
 */
export const labelRules = (languages?: readonly ScanLanguage[]): LabelRules => {
  const key = languages ? SCAN_LANGUAGES.filter((one) => languages.includes(one)).join(" ") : "";
  const kept = made.get(key);
  if (kept) return kept;
  const rules = rulesOf(languages ? wordsFor(languages) : ALL_WORDS);
  made.set(key, rules);
  return rules;
};

/** Every language's rules under their old names, for the readers that take no setting. */
export const {
  knowsLabelWord,
  saysStrength,
  asStrength,
  strengthIn,
  formOf,
  asForm,
  saysForm,
  saysRefills,
  directionsEnd,
  startsDirections,
  isOtherField,
  asDirections,
  saysDirections,
  directionsInDoubt,
  printedDay,
  isNameLine,
  offEdge,
  asRxNumber,
  asPharmacy,
  saysPrescriber,
  labelLines,
  readLabel,
} = labelRules();
