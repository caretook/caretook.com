import type { ScanLine } from "./scanText";

import { foldSearchText } from "../search/search";
import { CREDENTIAL } from "./credentials";
import { directionsWordsOf } from "./directionsWords";
import { lettersApart } from "./gatherLines";
import { any, type ScanLanguage, SCAN_LANGUAGES, type ScanWords, wordsFor } from "./words";

// Who prescribed a bottle and which pharmacy filled it, guessed from one look at its label for the person to
// confirm: by the label's own word for them, a letter or two off, a list of pharmacy chains, and the group's own
// contacts. It only offers, so it reads more than the label's rules, which must be right.

/** A contact of the group's, as the finder needs it. */
export type LabelContact = { name: string; pharmacy: boolean };
/** A name, and the printed row(s) it stood in. */
export type FoundContact = { value: string; from: readonly string[] };
type Lines = readonly Pick<ScanLine, "text">[];

/** Large US pharmacies and the shops that hold one, as each writes itself. */
const CHAINS = [
  "Walgreens",
  "Duane Reade",
  "CVS",
  "Rite Aid",
  "Walmart",
  "Sam's Club",
  "Costco",
  "Kroger",
  "Publix",
  "Safeway",
  "Albertsons",
  "H-E-B",
  "Hy-Vee",
  "Meijer",
  "Wegmans",
  "ShopRite",
  "Stop & Shop",
  "Giant Eagle",
  "Food Lion",
  "Harris Teeter",
  "Winn-Dixie",
  "Fred Meyer",
  "King Soopers",
  "Jewel-Osco",
  "Bartell Drugs",
  "Kinney Drugs",
  "Discount Drug Mart",
  "Health Mart",
  "Good Neighbor Pharmacy",
  "Medicine Shoppe",
  "Kaiser Permanente",
  "Express Scripts",
  "Optum Rx",
  "Caremark",
  "CenterWell",
  "PillPack",
  "Amazon Pharmacy",
  "Genoa Healthcare",
] as const;
/** Words of a label's notes that stand where a name would: "REFILLS: DR. AUTH REQUIRED", "PHARMACY ADVICE". */
const NOTES = [
  "required",
  "authorization",
  "authorize",
  "auth",
  "advice",
  "important",
  "information",
  "bedtime",
];
/** A maker's word ("… PHARMACEUTICALS"), whole or cut: a letter from "pharmacy", and no shop. */
const MAKER = /\bpharmac[eo]/i;
/** Plain words a letter from a chain's name. */
const NO_CHAIN = new Set(["public", "publics", "costo"]);

const wordsIn = (text: string): string[] =>
  foldSearchText(text)
    .replace(/['’]/g, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
/** Whether a word read is this one: a letter off when it is long enough that few others are. */
const reads = (said: string, word: string) => {
  const slips = word.length >= 9 ? 2 : word.length >= 6 ? 1 : 0;
  return said === word || (slips > 0 && lettersApart(said, word, slips) <= slips);
};
/** Whether these words stand in the row together, in their order. */
const holds = (row: readonly string[], name: readonly string[]) =>
  row.some((_, i) => name.every((word, k) => row[i + k] !== undefined && reads(row[i + k]!, word)));

const CHAIN_WORDS = CHAINS.map((name) => {
  const words = wordsIn(name);
  // Printed as one word too: "RITEAID", "HEB".
  return { name, ways: words.length > 1 ? [words, [words.join("")]] : [words] };
});

const upper = (text: string) => text.replace(/\s+/g, " ").trim();

type Rules = ReturnType<typeof rulesOf>;
function rulesOf(W: ScanWords) {
  const directions = directionsWordsOf(W);
  const sentence = new RegExp(`\\b${any(W.sentence)}\\b`, "i");
  const patient = /^\W*(?:patient|paciente|pt|pte)\b/i;
  const pharmacist = new RegExp(`\\b(?:${any(W.pharmacistWords)}|r\\.?ph|farmac[eé]utic[oa])\\b`, "i");
  const notSaid = new RegExp(`\\b${any(W.hold)}\\b|\\b${any(W.doNot)}\\b`, "i");
  /** A row that speaks to the reader, or names somebody else. */
  const others = (row: string) =>
    sentence.test(row) || patient.test(row) || pharmacist.test(row) || notSaid.test(row);
  const credentials = new RegExp(`(?:[,\\s]+\\b${any(W.credentials)}\\b\\.?)+\\s*$`);
  const stop = new RegExp(
    `\\d|[#|]|\\b(?:${any(W.nameStop)}|${any(W.otherField.filter((word) => !/^(?:drs?\??|dra|md|np)$/.test(word)))}|rx)\\b`,
    "i",
  );
  /** Words that say what a row is about, and are no name. */
  const known = new Set([
    ...W.prescriberWords,
    ...W.shopWords,
    ...W.pharmacistWords,
    ...W.house.filter((word) => /^\p{L}+$/u.test(word)),
    ...W.streets,
    ...Object.keys(W.forms),
    ...directions,
  ]);

  /** A letter or two off as well: a camera garbles them as it does a label's words. */
  const isNote = (word: string) =>
    word.length >= 4 && NOTES.some((note) => reads(word, note) || lettersApart(word, note, 1) <= 1);

  /** A person's name at the start of a text: up to a digit or another field's word, without the letters after it. */
  const nameAt = (text: string): string | null => {
    const name = upper(
      text
        .slice(0, stop.exec(text)?.index)
        .replace(/^[^\p{L}]+/u, "")
        .replace(/[\s:.,#(&/-]+$/u, ""),
    ).replace(credentials, "");
    // "Common brand(s): …" heads something else.
    if (/[:(]/.test(name)) return null;
    const own = wordsIn(name).filter((word) => !W.doctorTitle.includes(word));
    const isName =
      own.length > 0 &&
      own.length <= 4 &&
      own.some((word) => word.length >= 3) &&
      own.every((word) => /^\p{L}+$/u.test(word) && !(word.length > 2 && known.has(word))) &&
      !own.some(isNote);
    return isName ? name : null;
  };

  /** One-word headings before a prescriber, and each word that opens one of two ("prescribed BY"). */
  // The longer first: "prescribed by" is no "prescriber" named By.
  const heads = W.prescriberHead
    .map((head) => wordsIn(head.replace(/\\s\+/g, " ").replace(/\[(\p{L})\p{L}*\]/gu, "$1")))
    .sort((a, b) => b.length - a.length);
  const opens = (word: string, head: string) => {
    if (reads(word, head)) return true;
    // Cut short, as labels print it.
    return head.length >= 9 && word.length >= 4 && word.length < head.length && head.startsWith(word);
  };
  /** What stands after the label's word for a prescriber, or null for a row that opens with none. */
  const afterHead = (row: string): string | null => {
    const parts = [...row.matchAll(/[\p{L}\p{N}]+(?:\.(?=\p{L}\b))?/gu)];
    const said = parts.slice(0, 2).map(([word]) => wordsIn(word).join(""));
    const [first = ""] = said;
    const rest = (n: number) => {
      const last = parts[n - 1]!;
      return row.slice(last.index + last[0].length);
    };
    // A plain word the label uses for something else is never one misread: "PRESCRIPTION", "PROVIDED".
    if (W.prescription.includes(first) || first === "provided") return null;
    for (const head of heads) {
      if (!head.length || !opens(first, head[0]!)) continue;
      if (head.length === 1) return rest(1);
      if (said[1] === head[1]) return rest(2);
    }
    if (W.prescriberShort.some((short) => first.length >= 4 && lettersApart(first, short, 2) <= 2))
      return rest(1);
    // "MD:" heads a name; "DR." is the name's own.
    if (W.doctorTitle.includes(first)) return row;
    return new RegExp(`^\\W*${any(W.doctorLetters)}\\s*[:.]`, "i").test(row) ? rest(1) : null;
  };

  const shopWord = new RegExp(`\\b${any(W.shopWords)}\\b|\\p{L}\\s+${any(W.mailShop)}\\W*$`, "iu");
  const noOnes = new RegExp(`^(?:${W.noOnes.join("|") || "(?!)"})$`);
  const saysShop = (row: string) =>
    !MAKER.test(row) &&
    !wordsIn(row).some(isNote) &&
    (shopWord.test(row) ||
      wordsIn(row).some((word) => W.shopWords.some((shop) => shop.length >= 8 && reads(word, shop))));
  /** A shop's name on its row: with more than a word any pharmacy has. */
  const shopAt = (row: string): string | null => {
    const name = upper(row.slice(0, stop.exec(row)?.index).replace(/^[^\p{L}]+|[\s:.,#(-]+$/gu, ""));
    const own = wordsIn(name);
    const names = own.filter((word) => !noOnes.test(word) && !W.shopWords.some((shop) => reads(word, shop)));
    return own.length <= 6 && names.some((word) => word.length >= 3 && !directions.has(word)) ? name : null;
  };
  return { W, others, nameAt, afterHead, saysShop, shopAt, noOnes };
}

const kept = new Map<string, Rules>();
const rulesFor = (languages: readonly ScanLanguage[] = SCAN_LANGUAGES) => {
  const key = languages.join();
  if (!kept.has(key)) kept.set(key, rulesOf(wordsFor(languages)));
  return kept.get(key)!;
};

/** The words of a person's name, its title and the letters after it left out: the last is the surname. */
const personWords = (name: string, { W }: Rules) =>
  wordsIn(name.replace(new RegExp(`(?:[,\\s]+\\b${any(W.credentials)}\\b\\.?)+\\s*$`), "")).filter(
    (word) => !W.doctorTitle.includes(word),
  );

/** A shop's own words: with no word any pharmacy has. */
const shopOwn = (name: string, { noOnes, W }: Rules) =>
  wordsIn(name).filter((word) => !noOnes.test(word) && !W.shopWords.includes(word));

/** Whether two first names may be one person's: the same, or one's letter the other's. One not said is no objection. */
const firstsAgree = (a: string | undefined, b: string | undefined) =>
  !a || !b || a === b || ((a.length === 1 || b.length === 1) && a[0] === b[0]);

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv"]);
/**
 * A name's words but for the letters and the numbers after it ("PA", "FNP-C", "M D", "NPI 123"), two always left;
 * `named`: a word of them that is a name here.
 */
const unlettered = (words: readonly string[], named?: string): string[] => {
  const after = (count: number) => {
    const letters = words.slice(-count).join("");
    return words.length - count >= 2 && letters !== named && CREDENTIAL.has(letters);
  };
  const count = after(2)
    ? 2
    : after(1) || (words.length > 2 && /\d|^(?:npi|dea)$/.test(words.at(-1)!))
      ? 1
      : 0;
  return count ? unlettered(words.slice(0, -count), named) : [...words];
};
/** A person's words with the last name last ("Example, Jane A" turned round), and the "Jr" or "III" after them. */
const personOf = (name: string, rules: Rules) => {
  const words = personWords(name, rules);
  // "Do" is a name, "DO" a degree, as on a contact's card.
  const named = /(?<!\p{L})Do(?!\p{L})/u.test(name) ? "do" : undefined;
  const own = (from: readonly string[]) =>
    unlettered(
      from.filter((word) => !SUFFIXES.has(word)),
      named,
    );
  const [all, before] = [own(words), own(personWords(name.split(",")[0]!, rules))];
  return {
    // What stands before a comma is the last name alone, or the whole name with its letters after it.
    words:
      !name.includes(",") || !before.length ? all : before.length > 1 ? before : [...all.slice(1), ...before],
    suffix: words.find((word) => SUFFIXES.has(word)),
  };
};

/** Whether two people's first and middle names may be one person's: each beside the other's, as `firstsAgree`. */
const givenAgree = (a: readonly string[], b: readonly string[]) =>
  a.every((name, i) => firstsAgree(name, b[i]));

/** Where a contact's surname stands among the words read, or -1. */
const surnameAt = (said: readonly string[], name: readonly string[]) => {
  const surname = name.at(-1);
  return surname && surname.length >= 2 ? said.findIndex((word) => reads(word, surname)) : -1;
};

/**
 * Whether a name read on a label may be this contact: a person by surname, and the first name or its letter where
 * both say one; a shop by its own words.
 */
export function fitsContact(
  value: string,
  contact: LabelContact,
  languages?: readonly ScanLanguage[],
): boolean {
  const rules = rulesFor(languages);
  if (contact.pharmacy) {
    const [said, name] = [shopOwn(value, rules), shopOwn(contact.name, rules)];
    if (!said.length || !name.length) return false;
    // A chain's shop by its street too: "Wegmans on Main" is Wegmans.
    return holds(name, said) || holds(said, name);
  }
  const [said, name] = [personWords(value, rules), personWords(contact.name, rules)];
  const at = surnameAt(said, name);
  if (at < 0) return false;
  const [first] = said.filter((_, i) => i !== at);
  return !first || name.length < 2 || first[0] === name[0]![0];
}

/**
 * Whether a name read on a label is this contact, closely enough to link it unasked: the last name, each one's last
 * word ("James Smith" is not "Dr. James"), and the names before it, which must agree ("Andrea" is not "Andrew", nor
 * "John Brian" "John Alan"), as must a "Jr" where both say one. An initial is any name's of that letter; what one
 * leaves out is no objection.
 */
export function isContactOf(
  value: string,
  contact: LabelContact,
  languages?: readonly ScanLanguage[],
): boolean {
  if (contact.pharmacy) return fitsContact(value, contact, languages);
  const rules = rulesFor(languages);
  const [said, own] = [personOf(value, rules), personOf(contact.name, rules)];
  const [last, surname] = [said.words.at(-1), own.words.at(-1)];
  if (!last || !surname || surname.length < 2 || !reads(last, surname)) return false;
  if (said.suffix && own.suffix && said.suffix !== own.suffix) return false;
  return givenAgree(said.words.slice(0, -1), own.words.slice(0, -1));
}

/**
 * Whether two contacts are one person or one shop entered twice: a person by the same surname and "Jr", and first and
 * middle names that agree, a shop by the same words of its own ("CVS", "CVS Pharmacy"; never "CVS Main" and
 * "CVS Elm").
 */
export function isOneContact(a: LabelContact, b: LabelContact, languages?: readonly ScanLanguage[]): boolean {
  const rules = rulesFor(languages);
  if (a.pharmacy !== b.pharmacy) return false;
  if (a.pharmacy) {
    const [one, other] = [shopOwn(a.name, rules), shopOwn(b.name, rules)];
    return one.length > 0 && one.join(" ") === other.join(" ");
  }
  const [one, other] = [personOf(a.name, rules), personOf(b.name, rules)];
  if (!one.words.length || one.words.at(-1) !== other.words.at(-1) || one.suffix !== other.suffix)
    return false;
  return givenAgree(one.words.slice(0, -1), other.words.slice(0, -1));
}

/** Who prescribed it, from one look. */
export function findPrescriber(
  lines: Lines,
  contacts: readonly LabelContact[],
  languages?: readonly ScanLanguage[],
): FoundContact | null {
  const rules = rulesFor(languages);
  for (const [i, { text }] of lines.entries()) {
    if (rules.others(text)) continue;
    const said = rules.afterHead(text);
    if (said === null) continue;
    const name = rules.nameAt(said);
    if (name) return { value: name, from: [text] };
    // A narrow label prints the name under its heading.
    const under = lines[i + 1]?.text;
    if (/\p{L}|\d/u.test(said) || under === undefined || rules.others(under) || rules.saysShop(under))
      continue;
    const wrapped = rules.nameAt(under);
    if (wrapped) return { value: wrapped, from: [text, under] };
  }
  // No word of the label's: a row that names one of the group's own, by more than a surname a patient may share.
  for (const { text } of lines) {
    if (rules.others(text) || rules.saysShop(text)) continue;
    const said = wordsIn(text);
    for (const contact of contacts) {
      if (contact.pharmacy) continue;
      const name = personWords(contact.name, rules);
      const surname = name.at(-1) ?? "";
      if (name.length < 2 || surname.length < 4) continue;
      const at = said.findIndex((word) => reads(word, surname));
      if (at < 0) continue;
      const beside = [said[at - 1], said[at - 2], said[at + 1]];
      if (beside.some((word) => word !== undefined && (word === name[0] || word === name[0]![0])))
        return { value: contact.name, from: [text] };
    }
  }
  return null;
}

/** Which pharmacy filled it, from one look. */
export function findPharmacy(
  lines: Lines,
  contacts: readonly LabelContact[],
  languages?: readonly ScanLanguage[],
): FoundContact | null {
  const rules = rulesFor(languages);
  const rows = lines.map(({ text }) => ({ text, said: wordsIn(text).filter((word) => !NO_CHAIN.has(word)) }));
  for (const { text, said } of rows) {
    if (rules.others(text)) continue;
    const chain = CHAIN_WORDS.find(({ ways }) => ways.some((way) => holds(said, way)));
    if (chain) return { value: chain.name, from: [text] };
  }
  for (const { text, said } of rows) {
    if (rules.others(text)) continue;
    const own = contacts.find((contact) => {
      if (!contact.pharmacy) return false;
      const name = wordsIn(contact.name);
      const telling = name.filter((word) => !rules.noOnes.test(word) && !rules.W.shopWords.includes(word));
      return telling.join("").length >= 4 && holds(said, telling);
    });
    if (own) return { value: own.name, from: [text] };
  }
  for (const [i, { text }] of rows.entries()) {
    if (rules.others(text) || !rules.saysShop(text)) continue;
    const name = rules.shopAt(text);
    if (name) return { value: name, from: [text] };
    // "MAPLE EXAMPLE" over "PHARMACY".
    const over = lines[i - 1]?.text;
    if (over === undefined || rules.others(over) || /\d|:/.test(over)) continue;
    const both = rules.shopAt(`${over} ${text}`);
    if (both) return { value: both, from: [over, text] };
  }
  return null;
}
