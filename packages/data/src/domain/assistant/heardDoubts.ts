import type { QuickEntryContext, QuickEntryPart } from "../../db/schema/assistant/quickEntry";

// What to doubt in a line the phone heard, before it is saved: words that may
// be one of the group's medicines misheard, a dose with no medicine, and an
// ending that looks cut off. Pure and English only. It reads the parser's
// parts and context and changes neither; every doubt is a question to the
// person, never a change to the text.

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
/** The fewest letters a run needs to be compared by letters. */
const NEAR_FLOOR = 5;
/** The most medicines offered for a dose with none. */
export const MOST_OFFERED = 6;
/** The fewest sounds a name needs for a run one sound off to be asked about; a shorter one must match. */
const SOUND_FLOOR = 5;

const DOSE_SHAPE =
  /\b(gave|give|took|skipped|skip|refused|administered|tablets?|drops? of)\b|\b\d+\s*(mg|ml|milligrams?|milliliters?)\b/i;
/** Where the first line shaped like a dose ends, its trailing spaces apart: each line is an entry of its own. */
const doseLineEnd = (text: string) => {
  let from = 0;
  for (const line of text.split("\n")) {
    if (DOSE_SHAPE.test(line)) return from + line.trimEnd().length;
    from += line.length + 1;
  }
  return text.trimEnd().length;
};
const CANT_END = new Set(["at", "of", "the", "and", "to", "a", "an", "with", "for", "in", "on"]);
/** Words too common to be a medicine misheard when a run holds nothing else: "from the" is one sound off furosemide. */
const SMALL_WORDS = new Set(
  "a an and at for from he her his i in is it of on she so that the this to was with".split(" "),
);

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

type Found = { start: number; end: number; names: string[]; off: number; words: number };

/**
 * The doubts about heard text. `parts` is the parser's reading of the same text with the same context.
 * Call it only for text that came from the microphone.
 *
 * Each line is an entry of its own, and is doubted by itself: a medicine named in one line says nothing of
 * a dose in another. Only the last line can be cut off.
 */
export const heardDoubts = (
  text: string,
  parts: readonly QuickEntryPart[],
  context: QuickEntryContext,
): HeardDoubt[] => {
  const lines: { text: string; from: number; parts: QuickEntryPart[] }[] = [];
  let from = 0;
  for (const line of text.split("\n")) {
    lines.push({ text: line, from, parts: [] });
    from += line.length + 1;
  }
  if (lines.length === 1) return lineDoubts(text, parts, context);
  // Each part to its line, by where its own words stand in the text.
  let read = 0;
  for (const part of parts) {
    const at = text.indexOf(part.text.trim(), read);
    // A part whose words aren't in the text as they stand: the lines can't be told apart.
    if (at < 0) return lineDoubts(text, parts, context);
    read = at + part.text.trim().length;
    lines
      .filter((line) => line.from <= at)
      .at(-1)!
      .parts.push(part);
  }
  const last = lines.filter((line) => line.text.trim()).at(-1);
  return lines.flatMap((line) =>
    lineDoubts(line.text, line.parts, context).flatMap((doubt): HeardDoubt[] =>
      doubt.kind === "cutOff"
        ? line === last
          ? [doubt]
          : []
        : doubt.kind === "noMedicine"
          ? [{ ...doubt, at: doubt.at + line.from }]
          : [{ ...doubt, start: doubt.start + line.from, end: doubt.end + line.from }],
    ),
  );
};

const lineDoubts = (
  text: string,
  parts: readonly QuickEntryPart[],
  context: QuickEntryContext,
): HeardDoubt[] => {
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

  const found: Found[] = [];
  for (let at = 0; at < words.length; at++) {
    for (let length = 1; length <= 3 && at + length <= words.length; length++) {
      const run = words.slice(at, at + length);
      if (run.some((word) => known.has(word.plain) || /\d/.test(word.plain))) continue;
      const letters = run.map((word) => word.plain).join("");
      const place = { start: run[0]!.start, end: run.at(-1)!.end, words: length };
      const others = medicines.filter((medicine) => !inLine.has(medicine.name));

      if (length === 1 && LOOK_ALIKES.some((name) => fold(name) === letters)) {
        const alike = medicines.filter((medicine) => medicine.letters.startsWith(letters.slice(0, 3)));
        found.push({ ...place, names: alike.map((medicine) => medicine.name), off: 0 });
        continue;
      }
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
  if (
    names.length &&
    DOSE_SHAPE.test(text) &&
    !inLine.size &&
    !kinds.includes("dose") &&
    !kept.some((one) => one.names.length)
  )
    doubts.push({ kind: "noMedicine", at: doseLineEnd(text), names });
  if (CANT_END.has(words.at(-1)!.plain)) doubts.push({ kind: "cutOff" });
  return doubts;
};
