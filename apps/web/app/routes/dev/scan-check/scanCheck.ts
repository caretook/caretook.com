import type { Reading, ScannedField, ScanText } from "@caretook/data/domain";
import type { FixtureLabel } from "@caretook/data/scan-labels";
import type { LiveReading } from "~/lib/scan/liveReading";
import type { Verdict, WordScore } from "~/lib/scan/scoreScan";

import {
  drugNames,
  keepRead,
  matchDrug,
  medicationTarget,
  nearestDrugs,
  scanLinesText,
} from "@caretook/data/domain";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_NAMES } from "~/lib/medications/medicationNameList";
import { readPdf, readPicture, sortText } from "~/lib/native/textCapture";
import { liveReading } from "~/lib/scan/liveReading";
import { labelInView, scoreField, scoreWords } from "~/lib/scan/scoreScan";
import { drawLabel, jpegPdf, textPdf } from "./labelFiles";

// Scores the phone's reading of the made-up labels: live, as a photo, as a PDF,
// and what its own model adds. Numbers only.

const NAMES = drugNames(MEDICATION_NAMES);
export const TARGET = medicationTarget({
  matchName: (text) => matchDrug(text, NAMES),
  nearestNames: (text) => nearestDrugs(text, NAMES),
  lookUpBarcode: () => null,
  passes: [],
  now: () => new Date(),
});
const SHOWN = TARGET.fields.filter((field) => !field.quiet).map((field) => field.key);

type FieldScores = Partial<Record<ScannedField, Verdict>>;
type Score = { words: WordScore; fields: FieldScores };
export type LiveScore = Score & {
  id: string;
  /** From the label's coming into view: the first field, and the last one that came. */
  firstFieldMs: number | null;
  lastFieldMs: number | null;
  watchedMs: number;
};
type Kept = LiveScore & { text: ScanText };

const scoreFields = (label: FixtureLabel, reading: Reading<ScannedField>): FieldScores =>
  Object.fromEntries(SHOWN.map((key) => [key, scoreField(label.fields[key], reading.values[key])]));

const score = (label: FixtureLabel, text: ScanText, reading = TARGET.read(text)): Score => ({
  words: scoreWords(label, text.lines),
  fields: scoreFields(label, reading),
});

/** How long a label must be watched to count as seen. */
const WATCHED_MS = 3500;
/** How often the label in view is read: the camera says only what changed, and a steady label changes nothing. */
export const READ_EVERY_MS = 200;

/** Follows the labels as the Mac's screen shows them in turn. */
export function liveScorer() {
  const kept = new Map<string, Kept>();
  let now: { label: FixtureLabel; reading: LiveReading<ScannedField>; since: number } | null = null;
  let first: number | null = null;
  let last: number | null = null;
  let filled = 0;
  let inView = false;
  let latest: Reading<ScannedField> = { values: {}, unsure: [] };

  const finish = (at: number) => {
    if (!now) return;
    const { label, reading, since } = now;
    now = null;
    const text = reading.text();
    const one: Kept = {
      id: label.id,
      ...score(label, text, latest),
      firstFieldMs: first,
      lastFieldMs: last,
      watchedMs: Math.round(at - since),
      text,
    };
    const before = kept.get(label.id);
    // A label the phone was only just pointed at is seen better the next time round.
    if (!before || one.watchedMs > before.watchedMs) kept.set(label.id, one);
  };

  return {
    see(seen: ScanText, at: number) {
      const label = labelInView(SCAN_LABELS, seen.lines);
      if (label && label.id !== now?.label.id) {
        finish(at);
        now = { label, reading: liveReading(TARGET), since: at };
        [first, last, filled, latest] = [null, null, 0, { values: {}, unsure: [] }];
      }
      inView = label !== null;
      if (now && inView) now.reading.see(seen, at);
    },
    /** Every `READ_EVERY_MS`. */
    read(at: number) {
      if (!now || !inView) return;
      latest = now.reading.read(at);
      const count = SHOWN.filter((key) => latest.values[key] !== undefined).length;
      if (count > filled) {
        filled = count;
        last = Math.round(at - now.since);
        first ??= last;
      }
    },
    /** How many labels have been watched long enough. */
    done: () => [...kept.values()].filter((one) => one.watchedMs >= WATCHED_MS).length,
    finish(at: number) {
      finish(at);
      return [...kept.values()];
    },
  };
}
export const LABEL_COUNT = SCAN_LABELS.length;

export type ModelScore = {
  id: string;
  ms: number;
  failed?: string;
  /** Fields the rules left empty that the model filled, by what `keepRead` let through. */
  right: string[];
  wrong: string[];
  /** Values dropped: not in the text, or not that field's. */
  dropped: string[];
};

/** What the phone's model adds to the rules on one text, asked as a scan asks it. */
async function scoreModel(label: FixtureLabel, text: ScanText): Promise<ModelScore> {
  const reading = TARGET.read(text);
  const empty = TARGET.fields.filter(
    ({ key, quiet }) => !quiet && !reading.values[key] && !reading.unsure.includes(key),
  );
  const said = scanLinesText(text);
  const started = performance.now();
  const sorted = await sortText(empty, said);
  const one: ModelScore = {
    id: label.id,
    ms: Math.round(performance.now() - started),
    right: [],
    wrong: [],
    dropped: [],
  };
  if ("failed" in sorted) return { ...one, failed: sorted.failed };
  const kept = keepRead({ fields: empty }, sorted.values, said);
  for (const { key } of empty) {
    if (!sorted.values[key]?.trim()) continue;
    const value = kept[key];
    (value ? (scoreField(label.fields[key], value) === "right" ? one.right : one.wrong) : one.dropped).push(
      key,
    );
  }
  return one;
}

export async function scoreStills(fast: boolean) {
  const [picture, drawn, typed] = [SCAN_LABELS[0]!, SCAN_LABELS[1]!, SCAN_LABELS[2]!];
  const jpeg = await drawLabel(drawn);
  const reads = {
    picture: [picture, await readPicture((await drawLabel(picture)).blob, fast)],
    drawnPdf: [drawn, await readPdf(await jpegPdf(jpeg), fast)],
    typedPdf: [typed, await readPdf(textPdf(typed), fast)],
  } as const;
  return Object.fromEntries(
    Object.entries(reads).map(([name, [label, read]]) => [
      name,
      "failed" in read ? { failed: true } : { id: label.id, ...score(label, read.text) },
    ]),
  );
}

/** The model over what the camera gathered, and over every label's own text. */
export async function scoreModels(gathered: readonly Kept[], onOne: () => void) {
  const byId = new Map(SCAN_LABELS.map((label) => [label.id, label]));
  const live: ModelScore[] = [];
  for (const { id, text } of gathered) {
    live.push(await scoreModel(byId.get(id)!, text));
    onOne();
  }
  const clean: ModelScore[] = [];
  for (const label of SCAN_LABELS) {
    clean.push(await scoreModel(label, { lines: label.lines, barcodes: [] }));
    onOne();
  }
  return { live, clean };
}

/** The scores without the text they were made from. */
export const withoutText = (scores: readonly Kept[]): LiveScore[] =>
  scores.map(({ text: _text, ...one }) => one);

const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0);
/** The words found of those printed, over every label, in percent. */
export const wordsFound = (scores: readonly Pick<Score, "words">[]) =>
  Math.round(
    (1000 * sum(scores.map((s) => s.words.found))) / Math.max(1, sum(scores.map((s) => s.words.known))),
  ) / 10;
export const fieldCounts = (scores: readonly Pick<Score, "fields">[]) => {
  const all = scores.flatMap((s) => Object.values(s.fields));
  return Object.fromEntries(
    (["right", "wrong", "empty"] as const).map((verdict) => [
      verdict,
      all.filter((v) => v === verdict).length,
    ]),
  );
};
