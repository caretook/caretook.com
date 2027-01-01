import type { MedicationType } from "../../db/schema/medications/medication";

import { FORM_WORDS } from "../medications/medicationWords";
import { foldSearchText } from "../search/search";
import { isDeviceWord } from "./deviceWords";
import { lettersApart } from "./gatherLines";
import { ALL_WORDS, any } from "./words";

// Whether printed words are a known medicine's name. Exact or nothing: two salts
// or releases of one drug aren't the same medicine, and a letter's difference can
// be another drug, so a near name is only ever offered.

/** Salts, as printed. */
const SALTS = new Set(
  (
    "acetate anhydrous benzoate besylate bitartrate bromide calcium carbonate chloride citrate decanoate " +
    "dihydrate dipropionate disodium fumarate furoate gluconate hbr hcl hydrobromide hydrochloride lactate " +
    "magnesium maleate medoxomil mesylate monohydrate nitrate oxalate pamoate phosphate potassium propionate " +
    "sod sodium succ succinate sulfate tart tartrate tosylate trihydrate valerate xinafoate " +
    // Of two words ("Dabigatran etexilate mesylate"), and "Clopidogrel bisulfate".
    "etexilate bisulfate hyclate cl"
  ).split(" "),
);
/** Releases and the like: how the medicine comes out, part of which medicine it is. */
const RELEASES = new Set("cd cr dr ec er hfa ir la odt sa sr xl xr xt".split(" "));
/** What a pen or an inhaler is called, after the medicine's name: no part of which medicine it is. */
export const DEVICES = new Set(
  "solostar kwikpen flexpen flextouch penfill ellipta respimat handihaler diskus pressair inhub flexhaler twisthaler".split(
    " ",
  ),
);
const RELEASE_PHRASES = [
  ["extended", "release"],
  ["delayed", "release"],
  ["immediate", "release"],
];
const SPELLED: Record<string, string> = { hcl: "HCl", hbr: "HBr", cl: "chloride" };

const words = (text: string) => foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

export type DrugNames = {
  /** By a name's first word: each name's words and how it is written, the longest first. */
  byFirst: ReadonlyMap<string, readonly { words: readonly string[]; name: string }[]>;
  /** Each name folded, with the entry a pick fills in. */
  all: readonly { folded: string; name: string }[];
  /** Each name folded, with the first name of its entry: a brand's generic, a generic's own. */
  generic: ReadonlyMap<string, string>;
  /** Whether a listed name is commonly sold as this type, or nobody knows how it is sold. */
  mayBe?: (name: string, type: MedicationType) => boolean;
};
/** What a facts panel says a product is: sold over the counter, or a supplement. A pharmacy's bottle has none. */
export type PanelType = Extract<MedicationType, "otc" | "supplement">;

/** The names ready to match. An entry may hold brands ("Acetaminophen (Tylenol, Panadol)"): each is a name. */
export function drugNames(entries: readonly string[]): DrugNames {
  const byFirst = new Map<string, { words: string[]; name: string }[]>();
  const all: { folded: string; name: string }[] = [];
  const seen = new Set<string>();
  const genericOf = new Map<string, string>();
  /** A combination by its parts in order of the alphabet, as the first entry that has it writes it. */
  const combined = new Map<string, string>();
  for (const entry of entries) {
    const [first = "", brands] = entry.split(/\s*[()]/);
    // "Acetaminophen-hydrocodone" after "Hydrocodone-acetaminophen": one medicine, under the name it had first.
    const key = first.includes("-") ? foldSearchText(first).split("-").sort().join("-") : "";
    const generic = key ? (combined.get(key) ?? first) : first;
    if (key && !combined.has(key)) combined.set(key, first);
    for (const name of [first, ...(brands?.split(/,\s*/) ?? [])]) {
      const parts = words(name);
      const folded = parts.join(" ");
      if (!folded || seen.has(folded)) continue;
      seen.add(folded);
      genericOf.set(folded, generic);
      all.push({ folded, name });
      const first = byFirst.get(parts[0]!);
      if (first) first.push({ words: parts, name });
      else byFirst.set(parts[0]!, [{ words: parts, name }]);
    }
  }
  for (const names of byFirst.values()) names.sort((a, b) => b.words.length - a.words.length);
  return { byFirst, all, generic: genericOf };
}

/** A salt as Spanish writes it: the one list of them, folded. */
const SALTS_ES =
  "sodico sodica potasico potasica calcico calcica clorhidrato succinato tartrato besilato maleato fumarato sulfato fosfato citrato acetato".split(
    " ",
  );
/** Whether a word is a salt as a Spanish list writes it. */
export const isSpanishSalt = (word: string) => SALTS_ES.includes(foldSearchText(word));
/** Those, "LP" (liberación prolongada), and rarer salts and esters, to "is it one medicine" only: a label's cut word is never taken for one of them. */
const MORE_SUFFIXES = new Set([
  ...SALTS_ES,
  ..."lp axetil cilexetil mofetil disoproxil hemifumarate dimesylate tromethamine meglumine pivoxil proxetil".split(
    " ",
  ),
]);
/** How it is released, written out: a release's words to "is it one medicine", in English and Spanish. */
const SPELLED_RELEASES = new Set(
  (
    "extended release,delayed release,immediate release,sustained release,modified release,controlled release," +
    "prolonged release,slow release,timed release,long acting,short acting,enteric coated," +
    "de liberacion prolongada,de liberacion retardada,de liberacion extendida,de liberacion controlada," +
    "de liberacion sostenida,de liberacion lenta,de liberacion inmediata,liberacion prolongada," +
    "liberacion retardada,liberacion extendida,de accion prolongada,con cubierta enterica"
  ).split(","),
);
const lettersOf = (word: string) => foldSearchText(word).replace(/[^\p{L}\p{N}]/gu, "");
const isReleaseWord = (word: string) => RELEASES.has(lettersOf(word)) || lettersOf(word) === "lp";
export const isSaltWord = (word: string) => SALTS.has(lettersOf(word)) || MORE_SUFFIXES.has(lettersOf(word));
/** A name without the words at its end that say which salt it is or how it is released. */
function withoutSuffixes(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  // A medicine that is itself a salt or an element keeps its salt's words, and loses only its release's.
  const salts = parts.length > 0 && !isSaltWord(parts[0]!);
  let end = parts.length;
  for (let cut = true; cut && end > 1;) {
    cut = false;
    if (isReleaseWord(parts[end - 1]!) || (salts && isSaltWord(parts[end - 1]!))) {
      end--;
      cut = true;
      continue;
    }
    // "extended release", "delayed-release", "de liberación prolongada": written out.
    for (const count of [4, 3, 2, 1]) {
      if (end - count < 1) continue;
      const said = foldSearchText(parts.slice(end - count, end).join(" "))
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      if (!SPELLED_RELEASES.has(said)) continue;
      end -= count;
      cut = true;
      break;
    }
  }
  return parts.slice(0, end).join(" ");
}
/**
 * A name as "is it one medicine" compares it: the first name of its list entry (a brand's generic), without
 * the words after its first that say which salt it is or how it is released ("Sertraline HCl", "Diltiazem ER",
 * "Alendronate sodium", "Omeprazole delayed-release"; "Lopressor" is "Metoprolol tartrate" is "metoprolol").
 * A medicine that is itself a salt or an element ("Potassium chloride", "Calcium carbonate", "Sodium
 * bicarbonate") keeps its salt, and a combination written as one word ("lisinopril-HCTZ") is never its part.
 * The name shown keeps them.
 */
export function medicineKey(name: string, genericOf: (name: string) => string | null): string {
  const whole = oneKey(name, genericOf);
  // A combination is its parts, whatever their order and however joined ("Telmisartan-hydrochlorothiazide",
  // "hydrochlorothiazide / telmisartan", "Micardis HCT"): each part's own key, in order of the alphabet.
  const parts = whole.split(JOINED).filter(Boolean);
  if (parts.length < 2) return whole;
  return [...new Set(parts.map((part) => oneKey(part, genericOf)))].sort().join("-");
}
const FORMS: Record<string, string> = Object.fromEntries(
  (
    "er=er xr=er xt=er lp=er sr=sr dr=dr ec=dr ir=ir extended=er sustained=sr " +
    "controlled=cr prolonged=er prolongada=er extendida=er sostenida=sr controlada=cr delayed=dr " +
    "retardada=dr enteric=dr enterica=dr immediate=ir inmediata=ir succinato=succinate tartrato=tartrate " +
    "besilato=besylate maleato=maleate fumarato=fumarate sulfato=sulfate fosfato=phosphate " +
    "clorhidrato=hydrochloride hcl=hydrochloride citrato=citrate acetato=acetate sodico=sodium sodica=sodium"
  )
    .split(" ")
    .map((pair) => pair.split("=") as [string, string]),
);
/** Which salt and release a name says it is, in one spelling: "metoprolol succinate ER" is "er succinate". */
export function medicineForm(name: string, genericOf: (name: string) => string | null): string {
  const words = `${name} ${genericOf(name) ?? ""}`.split(/[\s()]+/).slice(1);
  const said = words.flatMap((word) => {
    const letters = lettersOf(word);
    return FORMS[letters] ?? (isSaltWord(word) || isReleaseWord(word) ? letters : []);
  });
  return [...new Set(said)].sort().join(" ");
}
const RELEASE_FORMS = new Set(["er", "sr", "dr", "ir", "cr", "cd", "la", "xl"]);
/**
 * Whether two names of one medicine each say which they are and say it otherwise: another salt ("metoprolol
 * tartrate", "metoprolol succinate"), or another release. One that says neither may be either.
 */
export function isOtherForm(one: string, other: string, genericOf: (name: string) => string | null): boolean {
  const [a, b] = [one, other].map((name) => medicineForm(name, genericOf).split(" ").filter(Boolean));
  const apart = (is: (word: string) => boolean) => {
    const [mine, theirs] = [a!.filter(is), b!.filter(is)];
    return mine.length > 0 && theirs.length > 0 && !mine.some((word) => theirs.includes(word));
  };
  return apart((word) => RELEASE_FORMS.has(word)) || apart((word) => !RELEASE_FORMS.has(word));
}
/** What joins a combination's parts: a hyphen or a slash, with or without spaces. */
export const JOINED = /\s*[-/]\s*/;
/** One name's key: its list entry's first name, followed to the end of any chain of names, salts and releases cut. */
function oneKey(name: string, genericOf: (name: string) => string | null): string {
  let now = name.trim();
  // A brand's generic may itself carry a salt, and the name under it may be a listed one's ("Nascobal" is
  // "Vitamin B12" is "Cyanocobalamin"): followed until nothing changes, never round a loop.
  const seen = new Set<string>();
  for (;;) {
    const cut = withoutSuffixes(genericOf(now) ?? now);
    const folded = foldSearchText(cut);
    if (folded === foldSearchText(now) || seen.has(folded)) return folded;
    seen.add(folded);
    now = cut;
  }
}

/** The medicine a listed name is one of: the first name of its entry ("Coumadin" is "Warfarin"), or null. */
export const genericOfDrug = (name: string, names: DrugNames): string | null =>
  names.generic.get(words(name).join(" ")) ?? null;

/** Whether a word names a release ("ER"), which belongs to the name wherever it's printed. */
export const isRelease = (word: string) => RELEASES.has(foldSearchText(word));

/** The releases a row or a name holds, each a word of its own; not a doctor's title ("DR. A. PLACEHOLDER"). */
export const releasesIn = (text: string) =>
  words(text.replace(/\bdr\./gi, " ")).filter((word) => RELEASES.has(word));

/** Whether `said` is the name `stands` with a release more, and nothing else: "Metoprolol ER" for "Metoprolol". */
export function addsRelease(stands: string, said: string): boolean {
  const [short, long] = [words(stands), words(said)];
  return (
    long.length > short.length &&
    short.every((word, i) => long[i] === word) &&
    long.slice(short.length).every((word) => RELEASES.has(word)) &&
    !short.some((word) => RELEASES.has(word))
  );
}

/** Whether a word says which salt it is, or is one of a release written out: a name without it is cut short. */
export const isSaltOrSpelledRelease = (word: string) => {
  const folded = foldSearchText(word);
  return SALTS.has(folded) || RELEASE_PHRASES.some((phrase) => phrase.includes(folded));
};

/**
 * The name printed, when every word of it is a listed name's, a salt's or a
 * release's ("METOPROLOL SUCCINATE ER" → "Metoprolol succinate ER"; two listed
 * names together are a combination). Null when any word isn't: never corrected.
 */
export function matchDrug(text: string, names: DrugNames): string | null {
  const said = words(text);
  // The marks between words are kept ("Lisinopril-hydrochlorothiazide").
  const marks = foldSearchText(text).match(/[^\p{L}\p{N}]+(?=[\p{L}\p{N}])/gu) ?? [];
  const lead = /^[\p{L}\p{N}]/u.test(foldSearchText(text)) ? 0 : 1;
  const out: string[] = [];
  let listed = 0;
  for (let i = 0; i < said.length;) {
    const name = names.byFirst.get(said[i]!)?.find((n) => n.words.every((w, k) => said[i + k] === w));
    const phrase = RELEASE_PHRASES.find((p) => p.every((w, k) => said[i + k] === w));
    let shown: string;
    let used = 1;
    // A salt's word can be a listed name too ("potassium"): it is one only where a name may start.
    if (listed && SALTS.has(said[i]!)) shown = SPELLED[said[i]!] ?? said[i]!;
    else if (name) {
      shown = listed ? name.name.charAt(0).toLowerCase() + name.name.slice(1) : name.name;
      used = name.words.length;
      listed++;
    } else if (listed && phrase) [shown, used] = [phrase.join("-"), phrase.length];
    else if (listed && RELEASES.has(said[i]!)) shown = said[i]!.toUpperCase();
    else if (listed && DEVICES.has(said[i]!)) {
      i++;
      continue;
    } else return null;
    const mark = i === 0 ? "" : (marks[i - 1 + lead] ?? " ").trim();
    out.push(i === 0 ? shown : (/^[-/]$/.test(mark) ? mark : " ") + shown);
    i += used;
  }
  return listed ? out.join("") : null;
}

/**
 * Fill first: the one listed medicine a misread name clearly is, as `matchDrug` writes it, or null. Only one word of
 * it may be off, by a letter (two when it has eight or more), and only when no other listed name is as near as
 * that: a wrong medicine spelled right is harder to notice than a right one misspelled, so with two near ones what
 * was read is shown. A short word is too near too many. A name cut short is the one listed name that starts so,
 * so the name shows before its row is read whole. A word a health device prints is never one: a cuff's
 * SYSTOLIC is a letter from Bystolic (B-4038).
 * `type`: what the product is, where its facts panel says so. Of several near names the one that may be of that type
 * is it (B-4653): a preference, so one near name alone is taken whatever its type.
 */
export function nearDrug(text: string, names: DrugNames, type?: PanelType): string | null {
  const said = words(text);
  const own = said.filter((word) => !SALTS.has(word) && !RELEASES.has(word) && !names.byFirst.has(word));
  const [word] = own;
  if (own.length !== 1 || !word || word.length < 5 || isDeviceWord(word)) return null;
  const slips = word.length >= 8 ? 2 : 1;
  // A digit is a letter misread ("METF0RMIN"); more of them is a number.
  if ((word.match(/\d/g) ?? []).length > slips) return null;
  // With no type to settle it, a second near name ends the search.
  const most = type && names.mayBe ? Infinity : 1;
  const near = new Set<string>();
  for (const { folded } of names.all) {
    // The cheap test first: this goes through the whole list.
    if (lettersApart(word, folded, slips) > slips || folded.includes(" ")) continue;
    near.add(folded);
    if (near.size > most) return null;
  }
  // A name the edge of view cut ("LISINOP"): the one listed name that starts so, a letter off when long.
  if (!near.size && word.length >= 6 && !/\d/.test(word)) {
    const off = word.length >= 8 ? 1 : 0;
    for (const { folded } of names.all) {
      if (folded.length <= word.length) continue;
      if (off ? lettersApart(word, folded.slice(0, word.length), off) > off : !folded.startsWith(word))
        continue;
      if (folded.includes(" ")) continue;
      near.add(folded);
      if (near.size > most) return null;
    }
  }
  const fitting = near.size > 1 ? [...near].filter((one) => names.mayBe!(one, type!)) : [...near];
  const name = fitting.length === 1 ? fitting[0] : undefined;
  return name ? matchDrug(said.map((one) => (one === word ? name : one)).join(" "), names) : null;
}

/** The fewest letters a listed name needs to be looked for inside other words ("iron" is in "environment"). */
const NAME_WITHIN = 6;
/** What a device runs on, printed on it, on one row or two: no medicine. */
const BATTERY = /\blithium[\s-]*(?:ion|batter)/gi;
const FILLED_CAPSULE = new RegExp(`^${any(ALL_WORDS.filledCapsule)}$`);
/** Whether a word is a form as a label prints one ("tablets", "liquigels"), or a salt. */
const isFormOrSalt = (word: string) =>
  FILLED_CAPSULE.test(word) ||
  Object.hasOwn(FORM_WORDS, word) ||
  Object.hasOwn(ALL_WORDS.forms, word) ||
  isSaltWord(word);
/**
 * Whether a photo's words hold a listed medicine's name, joined to its neighbors or not ("LISINOPRILTABLETS",
 * "FOLIC ACIDTABS"): enough to say what the photo is of, never to fill a name in. A name of one word is looked for
 * inside each printed word, one of more across its row; a shorter one ("senna") only where a printed word is that
 * name and then a form or a salt, whole ("SENNATABLETS"). A word a device prints ("oxygen") is none.
 */
export function namesMedicine(rows: readonly string[], names: DrugNames): boolean {
  // The rows stay apart where the battery's words ran over two of them.
  const text = rows.join("\n").replace(BATTERY, (said) => (said.includes("\n") ? "\n" : " "));
  const said = text.split("\n").map(words);
  const each = said.flat();
  const all = each.join(" ");
  const joined = said.map((row) => row.join("")).join(" ");
  return names.all.some(({ folded }) => {
    const letters = folded.replaceAll(" ", "");
    if (isDeviceWord(folded)) return false;
    if (letters.length < NAME_WITHIN)
      return each.some((word) => word.startsWith(folded) && isFormOrSalt(word.slice(folded.length)));
    return (letters === folded ? all : joined).includes(letters);
  });
}

/** Salt words sold as a product by themselves ("MAGNESIUM 250 MG"): whole, one may be the name. */
const NAMES_ALONE = new Set(["calcium", "magnesium", "potassium", "sodium"]);

/**
 * Whether what was read is no name of its own: only release words ("ER"), salt words never a name alone ("HCL",
 * "SUCCINATE"), the cut end of a salt word ("CIUM", "NATE") and scraps of a letter or two, the medicine's own
 * name out of view; or the brand a label notes beside the name ("for TOPROL XL"). A whole word a product is
 * sold under ("CALCIUM") may be the name.
 */
export function readsNoName(text: string): boolean {
  const said = words(text);
  // "Generic for", whole or cut ("eric for"): the word starts what was read, or follows a piece of the one before.
  if (said.slice(0, 2).some((word) => word === "for")) return true;
  const isPart = (word: string) =>
    !NAMES_ALONE.has(word) &&
    (SALTS.has(word) ||
      RELEASES.has(word) ||
      (word.length >= 3 && [...SALTS].some((salt) => salt !== word && salt.endsWith(word))));
  // A letter or two before it is the end of the name the edge of view cut ("E HCL").
  return said.some(isPart) && said.every((word) => isPart(word) || word.length <= 2);
}

/** Up to `limit` listed names nearest to what was read, the nearest first: to offer, never to fill in. */
export function nearestDrugs(text: string, names: DrugNames, limit = 5): string[] {
  const said = words(text).filter((word) => !SALTS.has(word) && !RELEASES.has(word));
  const whole = said.join(" ");
  if (whole.length < 3) return [];
  const slips = Math.max(1, Math.floor(whole.length / 4));
  const scored: { name: string; far: number }[] = [];
  for (const { folded, name } of names.all) {
    // A name among words that aren't one ("TYLENOL EXTRA STRENGTH") is as near as can be.
    const far = ` ${whole} `.includes(` ${folded} `) ? 0 : lettersApart(whole, folded, slips);
    if (far <= slips) scored.push({ name, far });
  }
  return scored
    .sort((a, b) => a.far - b.far || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ name }) => name);
}
