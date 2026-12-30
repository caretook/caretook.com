import type { DisplayKind } from "./displayNamer";
import type { ScanText } from "./scanText";

import { isNumber, scanTokens } from "./scanText";

// The words a home health device prints round its screen (a blood pressure cuff's SYSTOLIC, an oximeter's
// %SpO2). They say "a device", and none of them is ever a medicine's name read a letter off: a cuff's SYSTOLIC
// is one letter from the medicine Bystolic, and was filled in as it (B-4038).

/** Words only a device prints: one of them, with any other device word, says a device. */
const STRONG = new Set(["systolic", "diastolic", "sys", "dia", "mmhg", "kpa", "spo", "bpm", "prbpm"]);
/**
 * Of those, the two a label's directions say too ("hold if heart rate is below 60 bpm"; Spanish "al día", read with
 * no accent): each says a device only with another device word, both on lines of nothing but such words and numbers,
 * as a screen has them.
 */
const SAID_TOO = new Set(["bpm", "dia"]);
/** Words a device prints that a label or a page may print too ("check your pulse", "stop taking"). */
const WEAK = new Set([
  "pulse",
  "memory",
  "mem",
  "start",
  "stop",
  "set",
  "min",
  "pr",
  "oxygen",
  "heart",
  "rate",
]);

/** Whether a word (as `scanTokens` cuts it) is one a device prints. */
export const isDeviceWord = (word: string) => {
  const folded = word.toLowerCase();
  return STRONG.has(folded) || WEAK.has(folded);
};

/**
 * Whether a text's words say it is a device: two different device words, one at least a word only a device
 * prints (so "SYS" with "mmHg", "%SpO2" with "PRbpm", "SYSTOLIC" with "PULSE"; never "pulse" with "stop").
 */
export function saysDevice({ lines }: Pick<ScanText, "lines">): boolean {
  const rows = lines.map((line) => scanTokens(line.text));
  const said = (among: readonly string[][], only: (word: string) => boolean) => {
    const found = new Set(among.flat().filter(isDeviceWord));
    return found.size >= 2 && [...found].some(only);
  };
  // A direction may wrap ("hold if heart rate is below" over "60 bpm"), so the word beside it stands bare too.
  const bare = rows.filter((row) => row.every((word) => isDeviceWord(word) || isNumber(word)));
  return (
    said(rows, (word) => STRONG.has(word) && !SAID_TOO.has(word)) || said(bare, (word) => SAID_TOO.has(word))
  );
}

/** The words only one kind of device prints: a cuff's pressures, an oximeter's oxygen. */
const KIND_WORDS: readonly (readonly [DisplayKind, ReadonlySet<string>])[] = [
  ["cuff", new Set(["systolic", "diastolic", "sys", "dia", "mmhg", "kpa"])],
  ["oximeter", new Set(["spo", "prbpm"])],
];

/**
 * Which device the words round a screen name, where they say a device and name one kind only (a cuff's
 * SYSTOLIC, an oximeter's %SpO2): the reader then need not ask which it is. None where both kinds' words stand
 * in view, or neither's.
 */
export function deviceKindSaid(text: Pick<ScanText, "lines">): DisplayKind | null {
  if (!saysDevice(text)) return null;
  const found = new Set(
    text.lines.flatMap((line) => scanTokens(line.text)).map((word) => word.toLowerCase()),
  );
  const kinds = KIND_WORDS.filter(([, words]) => [...words].some((word) => found.has(word)));
  return kinds.length === 1 ? kinds[0]![0] : null;
}

/**
 * What the readers made of a photo's words: nothing; nothing they take, though one read a value of its own in
 * them (`mention`: a note that names a medicine); a page's rows; a label; or what only may be a label.
 */
export type PhotoTaken = "none" | "mention" | "page" | "label" | "maybeLabel";

/** A photo no reader takes, with fewer words than this, is a device's: its screen shows a few, or none. */
const FEW_WORDS = 12;
/** A photo no reader takes, with this many words (of three letters or more) or more, is a page of words. */
export const WORDY_PHOTO = 40;
/** So is one whose lines hold this many such words each, or more: written lines, not a word here and there. */
const WRITTEN_LINE = 2.5;

/** The words in view that count: tokens of three letters or more. The one count the live scan and a photo share. */
export const scanWords = (text: Pick<ScanText, "lines">): string[] =>
  text.lines.flatMap((line) => scanTokens(line.text)).filter((word) => word.length >= 3);

/**
 * Whether a photo prints a medicine's name read in it (a listed name is written out as listed, "succinate" for a
 * label's SUCC, so its first word is what shows). One it doesn't was a near one's, corrected from some other word.
 */
export function showsName(text: Pick<ScanText, "lines">, name: string | undefined): boolean {
  // Cut as the words are, so a listed "Sulfamethoxazole-trimethoprim" is found in a label that prints a space.
  const first = scanTokens(name ?? "")[0];
  if (!first) return true;
  return text.lines.some((line) => scanTokens(line.text).includes(first));
}

/**
 * Whether a photo is a device's, to be read by the device reader and not for its words. A page's rows and a
 * label that is surely one are never a device. Device words say one. What only may be a label is none on a
 * name alone that the photo doesn't even print (`named`: whether it does): the name was a near one's. And a
 * photo no reader takes is a device's when it holds next to no words; and, where no reader read anything in
 * it, with the things behind it too, unless it is a page of words (a letter, a note): many, or lines of them.
 */
export function isDevicePhoto(text: Pick<ScanText, "lines">, taken: PhotoTaken, named = true): boolean {
  if (taken === "page" || taken === "label") return false;
  if (saysDevice(text)) return true;
  if (taken === "maybeLabel") return !named;
  const words = scanWords(text);
  if (words.length < FEW_WORDS) return true;
  if (taken === "mention") return false;
  return words.length < WORDY_PHOTO && words.length < WRITTEN_LINE * text.lines.length;
}
