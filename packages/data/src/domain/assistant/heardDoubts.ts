import type { QuickEntryContext, QuickEntryPart } from "../../db/schema/assistant/quickEntry";

import { AMOUNT_UNITS, COMPLETION_SUBJECTS, GETTING_WORDS } from "./quickEntryDoseWords";
import { AFTER_AMOUNT } from "./quickEntryFractions";
import { spelledNumber } from "./quickEntryNumberWords";
import { SUGAR_PER_VOLUME, UNIT_WORDS } from "./quickEntryVitalWords";

// What to doubt in a line the phone heard, before it is saved: words that may
// be one of the group's medicines misheard, a dose with no medicine, a
// reading whose half was lost, and an ending that looks cut off. Pure and
// English only. It reads the parser's parts and context and changes neither;
// every doubt is a question to the person, never a change to the text.

export type HeardDoubt =
  | {
      kind: "otherMedicine";
      /** The heard words as they stand in the text, from `start` up to `end`. */
      heard: string;
      start: number;
      end: number;
      /** The group's medicines it may have been; none for a look-alike with nothing alike in the group. */
      names: string[];
    }
  | {
      kind: "noMedicine";
      /** Where in the text the dose's own line ends: a picked name goes in there. */
      at: number;
      names: string[];
    }
  | {
      kind: "half";
      /** The number and its half as they stand in the text ("172 and a half"), from `start` up to `end`. */
      heard: string;
      start: number;
      end: number;
      /** The one way to write it that is read whole: "172.5", its unit kept. */
      names: [string];
    }
  | { kind: "cutOff" };

/** Public medicine names that sound like common ones: heard, and not the group's, they are asked about. */
export const LOOK_ALIKES: readonly string[] = [
  "Lispro",
  "Lisdexamfetamine",
  "Losartan",
  "Lovastatin",
  "Lamotrigine",
  "Latuda",
  "Lanoxin",
  "Metoprolol",
  "Methotrexate",
  "Fosinopril",
  "Torsemide",
  "Fluoxetine",
  "Donnatal",
  "Atenolol",
];

/** How far off by letters a run may be from a medicine and still be asked about, by the name's length. */
const NEAR = 0.34;
/** The same for a look-alike of the list below: "Lispro" may be their Lisinopril, "Methotrexate" is no Metformin. */
const LOOKS_ALIKE = 0.5;
/** The fewest letters a run needs to be compared by letters. */
const NEAR_FLOOR = 5;
/** The most medicines offered for a dose with none. */
export const MOST_OFFERED = 6;
/** The fewest sounds a name needs for a run one sound off to be asked about; a shorter one must match. */
const SOUND_FLOOR = 5;

const DOSE_SHAPE =
  /\b(gave|give|took|skipped|skip|refused|administered|tablets?|drops? of)\b|\b\d+\s*(mg|ml|milligrams?|milliliters?)\b/i;
const DOSE_VERB = /\b(?:gave|give|took|skipped|skip|refused|administered)\b/i;
/** Words of a dose that name nothing given: who gave or got it, when, how much, and "her pills". */
const NAMES_NOTHING = new Set([
  ...COMPLETION_SUBJECTS,
  ...GETTING_WORDS,
  ...(
    "gave give took skipped skip refused administered him them my our your me us mother father mum mama papa " +
    "grandma grandpa wife husband medicine medicines medication medications med meds pill pills everything all " +
    "some something one both each half quarter whole full single another other usual regular normal next first " +
    "second third extra late early scheduled morning mornings noon midday afternoon evening night nightly " +
    "midnight bedtime daily am pm m p oclock ago minute minutes hour hours only also still earlier later prn " +
    "please ok okay um uh no not past orally monday tuesday wednesday thursday friday saturday sunday think " +
    "thanks thank you well tablet tablets strength"
  ).split(" "),
]);
/** Whether a word of a dose names nothing given: a small word, who, when, or how much. */
export const isDoseWord = (word: string) =>
  [SMALL_WORDS, AFTER_AMOUNT, NAMES_NOTHING].some((set) => set.has(word)) || AMOUNT_UNITS.test(word);
/** What follows one of these says why, how or to whom, up to a mark or a number: "for her headache". */
const ASIDE = new Set(
  "for with because before after when while since during until in by to from on as per".split(" "),
);
/** Words before a name that say nothing of it: "um, Zyrbolo", "the Zyrbolo", "I think it was Zyrbolo". */
const LEADS_NAME =
  /^(?:[\s,]*(?:um+|uh+|er+|so|ok|okay|well|like|maybe|i think|i guess|it was|that was|the|an?|some|her|his|my)(?![\p{L}\p{N}'’]))+/iu;
/** A word or two after a dose that tell of something else, or nothing: "thanks", "slept well", "no problems", "ate lunch". */
const TELLS_ELSE =
  /^(?:thanks?|thx|problems?|issues?|complaints?|good|great|fine|well|better|lunch|dinner|breakfast|slept|ate|drank|went|felt|threw|woke|left|came|sat|sleeping|eating|resting|all|\p{L}{2,}ed)$/u;
// "point": a reading whose decimals were lost ("Her temperature is 101 point").
const CANT_END = new Set(["at", "of", "the", "and", "to", "a", "an", "with", "for", "in", "on", "point"]);
/** Words too common to be a medicine misheard when a run holds nothing else: "from the" is one sound off furosemide. */
const SMALL_WORDS = new Set(
  "a an and at for from he her his i in is it of on she so that the this to was with".split(" "),
);

/** Words that go on after a reading, beside those after any amount (`AFTER_AMOUNT`) and its units. */
const AFTER_READING = new Set([
  ...Object.keys(UNIT_WORDS),
  ...[
    "fasting",
    "resting",
    "standing",
    "sitting",
    "lying",
    "over",
    "under",
    "during",
    "since",
    "until",
    "from",
  ],
  ...["is", "was", "but", "or", "up", "down", "right", "both", "her", "his", "their", "mom", "dad"],
]);

/** A whole number, perhaps its unit, then a half as dictation writes one: "172 and a half", "172 1/2", "172½". */
const HALF =
  /(?<![\d.,:/])(\d+)(\s+[a-z]+)??(?:\s*½|\s+(?:and\s+)?1[/⁄]2(?![\d/⁄])|,?\s+and\s+(?:(?:a|one)\s+)?half\b)/gi;

type Word = { plain: string; start: number; end: number };

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A text's words with their places: letters and digits, an apostrophe inside kept with its word. */
const wordsIn = (text: string): Word[] =>
  [...text.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu)].map((match) => ({
    // "lisinopril's" is lisinopril; any other apostrophe just goes.
    plain: fold(match[0])
      .replace(/['’]s$/, "")
      .replace(/['’]/g, ""),
    start: match.index,
    end: match.index + match[0].length,
  }));

const plainWords = (text: string) => wordsIn(text).map((word) => word.plain);

/** Letters a hearing mixes up: a change within a group costs half. */
const ALIKE = ["aeiouy", "cszx", "ckqg", "bp", "dt", "fv", "mn", "gj"];
const cost = (a: string, b: string) =>
  a === b ? 0 : ALIKE.some((group) => group.includes(a) && group.includes(b)) ? 0.5 : 1;
/** Letter distance, a change between letters that sound alike costing half. */
const distance = (a: string, b: string, change: (a: string, b: string) => number = cost) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) {
      next.push(
        Math.min((row[j] ?? 0) + change(a.charAt(i), b.charAt(j)), (row[j + 1] ?? 0) + 1, (next[j] ?? 0) + 1),
      );
    }
    row = next;
  }
  return row[b.length] ?? 0;
};
const whole = (a: string, b: string) => (a === b ? 0 : 1);

const SOUNDS: Partial<Record<string, string>> = { b: "p", d: "t", z: "s", v: "f", c: "k", g: "k", q: "k" };
/** A word as its consonant sounds: vowels, h, w and y dropped, letters that sound alike written alike. */
const soundsOf = (letters: string) => {
  let sounds = "";
  for (const letter of letters.replace(/ph/g, "f").replace(/x/g, "ks")) {
    if (!/[a-z]/.test(letter) || "aeiouhwy".includes(letter)) continue;
    const sound = SOUNDS[letter] ?? letter;
    if (!sounds.endsWith(sound)) sounds += sound;
  }
  return sounds;
};

/**
 * The parts of a line that say a dose, from its verb on (all of it with no verb), and a word or two alone right
 * after one: "gave 2 tablets, Tylenol". Any other part is none of the dose: "gave 10 mg at 8, pulse 72", "gave
 * 10 mg and she slept".
 */
const doseParts = (line: string) => {
  const verb = DOSE_VERB.exec(line);
  const parts = verb
    ? line.slice(verb.index).split(/[,.;:!?](?=\s|$)|\band\s+(?=(?:she|he|they|i|we)\b)/i)
    : [line];
  // "gave 2 tablets, um, Zyrbolo": a filler between them parts nothing.
  const said = parts.filter((part, at) => !at || plainWords(part.replace(LEADS_NAME, "")).length > 0);
  return said.filter((part, at) => {
    if (DOSE_SHAPE.test(part)) return true;
    const words = plainWords(part.replace(LEADS_NAME, ""));
    const alone =
      words.length <= 2 &&
      !/\d/.test(part) &&
      !COMPLETION_SUBJECTS.has(words[0] ?? "") &&
      !words.some((word) => TELLS_ELSE.test(word));
    return alone && at > 0 && DOSE_SHAPE.test(said[at - 1]!);
  });
};

/** Whether the words just before a name lead aside, or the one after it says it is still to come: "for iron", "Tylenol later". */
const isAside = (words: readonly Word[], at: number, end: number, line: string) => {
  if (/^(?:later|due|tomorrow)$/.test(words[end]?.plain ?? "")) return true;
  for (let k = at - 1; k >= Math.max(0, at - 3); k--) {
    const { plain } = words[k]!;
    if (/[,.;:!?]/.test(line.slice(words[k]!.end, words[k + 1]!.start)) || /\d/.test(plain)) return false;
    if (DOSE_VERB.test(plain)) return false;
    if (ASIDE.has(plain)) return true;
  }
  return false;
};

/** Foods the lists of supplements have, which a dose is taken with: "with honey". */
const FOODS =
  /^(?:honey|coffee|(?:\w+ )?tea|apples?|bananas?|lemon|oranges?|grapefruit|prunes?|pineapple|papaya|blueberr(?:y|ies)|cinnamon|cocoa|rice|ginger|cranberry|garlic|milk|oats?|water)$/i;
/**
 * Whether a name is another medicine given with the one before it, "Gave metoprolol with lisinopril": right after
 * "with" or "plus", whose it is or how much between.
 */
const isGivenWith = (line: string, start: number, name: string) =>
  !FOODS.test(name) &&
  !/^\s*juice\b/i.test(line.slice(start + name.length)) &&
  /\b(?:with|plus)\s+(?:(?:her|his|my|their|the|an?|some|one|two|half|\d\S*|mg|tab(?:let)?s?|of|doses?|morning|noon|evening|night(?:ly)?)\s+)*$/i.test(
    line.slice(0, start),
  );

/**
 * Whether a dose's words name what was given, the group's or not: a word that is none of a dose's own. Any such
 * word counts, as another medicine offered for the one said is the worse error.
 */
const namesWhat = (said: string, people: ReadonlySet<string>) => {
  const plain = plainWords(said);
  let aside = false;
  for (let at = 0; at < plain.length; at++) {
    const word = plain[at]!;
    const number = /^\d/.test(word) ? 1 : (spelledNumber(plain, at)?.length ?? 0);
    if (number || ASIDE.has(word)) {
      aside = !number;
      at += Math.max(number - 1, 0);
    } else if (!aside && !isDoseWord(word) && !people.has(word)) return true;
  }
  return false;
};

type Found = { start: number; end: number; names: string[]; off: number; words: number };

/**
 * The doubts about heard text. `read` is the parser's reading of a line with the same context. Call it only
 * for text that came from the microphone: `from` is where the heard words begin, and no line before it is
 * doubted. `whose` knows a medicine by any of its names: another's, said for a dose, is told.
 *
 * Each line is an entry of its own, read and doubted by itself: a medicine named in one line says nothing of
 * a dose in another. Any heard line may be cut off, each take ending one; it is said once.
 */
export const heardDoubts = (
  text: string,
  read: Read,
  context: QuickEntryContext,
  from = 0,
  whose: Whose = () => undefined,
): HeardDoubt[] => {
  const doubts: HeardDoubt[] = [];
  let cutOff = false;
  let at = 0;
  for (const line of text.split("\n")) {
    const start = at;
    at += line.length + 1;
    if (start < from || !line.trim()) continue;
    for (const doubt of lineDoubts(line, read, context, whose)) {
      if (doubt.kind === "cutOff") cutOff = true;
      else if (doubt.kind === "noMedicine") doubts.push({ ...doubt, at: doubt.at + start });
      else doubts.push({ ...doubt, start: doubt.start + start, end: doubt.end + start });
    }
  }
  if (cutOff) doubts.push({ kind: "cutOff" });
  return doubts;
};

type Read = (line: string) => readonly QuickEntryPart[];
/**
 * What a name is, by its generic: one of the group's medicines, another the app knows, one it knows that may be
 * theirs under a name it doesn't ("known"), or nothing known.
 */
export type Whose = (name: string) => "ours" | "other" | "known" | undefined;

/** The readings and the dose amounts a line is read as, each as one string to compare. */
const valuesOf = (parts: readonly QuickEntryPart[]) => {
  const actions = parts.flatMap((part) => part.readings[0]?.actions ?? []);
  return {
    vitals: actions.flatMap((action) =>
      action.type === "logVital" ? action.readings.map((reading) => JSON.stringify(reading)) : [],
    ),
    doses: actions.flatMap((action) => (action.type === "logDose" ? [action.amount ?? ""] : [])).join("|"),
  };
};

/**
 * The halves said after a reading, which the parser drops: asked about where the line with ".5" written in
 * gives a reading it doesn't give as heard. A half that is a dose's own ("172 and a half tablet of
 * metformin") changes the dose too, and isn't the reading's.
 */
const halfDoubts = (text: string, parts: readonly QuickEntryPart[], read: Read): HeardDoubt[] => {
  const before = valuesOf(parts);
  return [...text.matchAll(HALF)].flatMap((match): HeardDoubt[] => {
    const [heard, number = "", unit = ""] = match;
    if (unit && !Object.hasOwn(UNIT_WORDS, unit.trim().toLowerCase())) return [];
    const start = match.index;
    const end = start + heard.length;
    // "weight 172, and a half cup of water": a half of something named is no part of the reading.
    const next = /^\s+(\p{L}+)/u.exec(text.slice(end))?.[1]?.toLowerCase();
    if (next && (next === "of" || !(AFTER_AMOUNT.has(next) || AFTER_READING.has(next)))) return [];
    const name = `${number}.5${unit}`;
    const after = valuesOf(read(text.slice(0, start) + name + text.slice(end)));
    // Counted, as two readings of one line may be the same.
    const times = (vitals: readonly string[], vital: string) => vitals.filter((v) => v === vital).length;
    const reads = after.vitals.some((vital) => times(after.vitals, vital) > times(before.vitals, vital));
    if (after.doses !== before.doses || !reads) return [];
    return [{ kind: "half", heard, start, end, names: [name] }];
  });
};

const lineDoubts = (text: string, read: Read, context: QuickEntryContext, whose: Whose): HeardDoubt[] => {
  const parts = read(text);
  const words = wordsIn(text);
  if (!words.length) return [];
  const medicines = context.medications.map((medication) => ({
    name: medication.name,
    letters: plainWords(medication.name).join(""),
  }));
  const known = new Set([
    ...medicines.map((medicine) => medicine.letters),
    ...context.medications.flatMap((medication) => plainWords(medication.name)),
    ...context.providers.flatMap((provider) => plainWords(provider.name)),
    // One of theirs by its other name: "Lanoxin" is the group's digoxin.
    ...words.flatMap((word) => (whose(word.plain) === "ours" ? [word.plain] : [])),
  ]);
  const said = (letters: string) =>
    words.some((_, at) =>
      [1, 2, 3].some(
        (length) =>
          words
            .slice(at, at + length)
            .map((word) => word.plain)
            .join("") === letters,
      ),
    );
  const inLine = new Set(medicines.filter((medicine) => said(medicine.letters)).map((m) => m.name));
  const kinds = parts.map((part) => part.readings[0]?.kind);
  // Sound-alikes are asked only of a line read as doses, rounds and notes: any other reading found its own words.
  const bySound = kinds.every((kind) => kind === "dose" || kind === "note");

  const whoseRun = (at: number, length: number) =>
    whose(text.slice(words[at]!.start, words[at + length - 1]!.end).replace(/['’]s$/i, ""));
  /** Whether a run is, or holds, a medicine the app knows that isn't said to be theirs. */
  const isKnownRun = (at: number, length: number): boolean =>
    ["other", "known"].includes(whoseRun(at, length) ?? "") ||
    (length > 1 && (isKnownRun(at, length - 1) || isKnownRun(at + 1, length - 1)));

  const found: Found[] = [];
  for (let at = 0; at < words.length; at++) {
    for (let length = 1; length <= 3 && at + length <= words.length; length++) {
      const run = words.slice(at, at + length);
      if (run.some((word) => known.has(word.plain) || /\d/.test(word.plain))) continue;
      const letters = run.map((word) => word.plain).join("");
      const place = { start: run[0]!.start, end: run.at(-1)!.end, words: length };
      const is = whoseRun(at, length);
      const others = medicines.filter((medicine) => !inLine.has(medicine.name));

      if (length === 1 && LOOK_ALIKES.some((name) => fold(name) === letters)) {
        const alike = medicines.filter(
          (medicine) =>
            medicine.letters.startsWith(letters.slice(0, 3)) &&
            distance(letters, medicine.letters) / medicine.letters.length <= LOOKS_ALIKE,
        );
        // It may be one of theirs that no list has: nothing to ask, with no name to offer.
        if (!alike.length && is === "known") continue;
        found.push({ ...place, names: alike.map((medicine) => medicine.name), off: 0 });
        continue;
      }
      // A medicine the app knows, said right, is that one: no other is offered for it, nor for it and a word beside it.
      if (isKnownRun(at, length)) continue;
      const sounds = soundsOf(letters);
      const soundAlike = (name: string) => {
        if (!bySound || !sounds) return undefined;
        const wanted = soundsOf(name);
        if (sounds === wanted) return 0;
        if (wanted.length < SOUND_FLOOR || inLine.size) return undefined;
        if (run.every((word) => SMALL_WORDS.has(word.plain))) return undefined;
        return distance(sounds, wanted, whole) <= 1 ? 0.5 : undefined;
      };
      const near = (name: string) => {
        if (letters.length < NEAR_FLOOR) return undefined;
        const off = distance(letters, name) / name.length;
        return off <= NEAR ? off : undefined;
      };
      const matches = others.flatMap((medicine) => {
        const off = [soundAlike(medicine.letters), near(medicine.letters)].filter((n) => n !== undefined);
        return off.length ? [{ name: medicine.name, off: Math.min(...off) }] : [];
      });
      if (matches.length)
        found.push({
          ...place,
          names: matches.sort((a, b) => a.off - b.off).map((match) => match.name),
          off: Math.min(...matches.map((match) => match.off)),
        });
    }
  }

  // The closest first, then the shortest run; each stretch of the text and each name is asked about once.
  found.sort((a, b) => a.off - b.off || a.words - b.words || a.start - b.start);
  const asked = new Set<string>();
  const kept: Found[] = [];
  for (const one of found) {
    if (kept.some((other) => one.start < other.end && other.start < one.end)) continue;
    const names = one.names.filter((name) => !asked.has(name));
    if (one.names.length && !names.length) continue;
    names.forEach((name) => asked.add(name));
    kept.push({ ...one, names });
  }
  // A sugar reading's unit ("126 mg/dL") has a dose's shape and is none.
  const doses = doseParts(text.replace(SUGAR_PER_VOLUME, ""));
  const unnamedDose = doses.length > 0 && !inLine.size && !kinds.includes("dose") && !kept.length;
  // Beside a dose of theirs, the notes that say another was given: "She took her metoprolol and lisinopril".
  const beside =
    !kept.length && kinds.includes("dose")
      ? parts.flatMap((part, at) =>
          kinds[at] === "note" && doseParts(part.text).length ? [fold(part.text)] : [],
        )
      : [];
  // … and the dose's own note, which may say one was given with it: "Gave metoprolol with lisinopril".
  const withIt =
    !kept.length && kinds.includes("dose")
      ? parts.flatMap((part) => {
          const action = part.readings[0]?.actions[0];
          return action?.type === "logDose" && action.note ? [fold(action.note)] : [];
        })
      : [];
  // The medicines the app knows by name, the longest runs of words first: theirs, or one the group doesn't have.
  const named =
    unnamedDose || beside.length || withIt.length
      ? [3, 2, 1].flatMap((length) =>
          words.slice(length - 1).flatMap((last, at) => {
            const place = { start: words[at]!.start, end: last.end };
            const said = text.slice(place.start, place.end);
            const given =
              withIt.some((note) => note.includes(fold(said))) && isGivenWith(text, place.start, said);
            if (!unnamedDose && !given && !beside.some((note) => note.includes(fold(said)))) return [];
            const is = whose(said.replace(/['’]s$/i, ""));
            return is ? [{ ...place, is, aside: !given && isAside(words, at, at + length, text) }] : [];
          }),
        )
      : [];
  const other = named.find(({ is, aside }) => is === "other" && !aside);
  if (other) kept.push({ start: other.start, end: other.end, names: [], off: 0, words: 1 });
  const doubts: HeardDoubt[] = kept
    .sort((a, b) => a.start - b.start)
    .map(({ start, end, names }) => ({
      kind: "otherMedicine",
      heard: text.slice(start, end),
      start,
      end,
      names,
    }));

  // The medicines whose strength is a number the line says come first; a few fit under a box.
  const numbers = new Set(text.match(/\d+(?:\.\d+)?/g));
  const fits = (strength?: string | null) =>
    (strength?.match(/\d+(?:\.\d+)?/g) ?? []).some((n) => numbers.has(n));
  const names = [
    ...context.medications.filter((medication) => fits(medication.strength)),
    ...context.medications.filter((medication) => !fits(medication.strength)),
  ]
    .map((medication) => medication.name)
    .slice(0, MOST_OFFERED);
  // Never where the line names something: the group's others are no answer to it.
  const people = new Set(
    [context.recipient ?? "", ...(context.members ?? []).map((member) => member.name)].flatMap(plainWords),
  );
  if (names.length && unnamedDose && !named.length && !doses.some((said) => namesWhat(said, people)))
    doubts.push({ kind: "noMedicine", at: text.trimEnd().length, names });
  doubts.push(...halfDoubts(text, parts, read));
  if (CANT_END.has(words.at(-1)!.plain)) doubts.push({ kind: "cutOff" });
  return doubts;
};
