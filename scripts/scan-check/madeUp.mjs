// Whether a scan recording is of one of our printed made-up labels and of nothing else: the only kind that may be
// in the repo (docs/domain/scan.md). The pull, the pre-commit hook and a tooling test all ask here. It answers
// with counts, never with a word of the recording.

import { printLabel } from "../../packages/data/src/domain/scan/printLabels.fixture.ts";

/** How much of a row must be the label's own: the rest may be misread. */
export const ALIKE = 0.75;
/** A row shorter than this, spaces aside, must be whole words of the label: too short to be "mostly" anything. */
const SHORT = 6;

const squeezed = (text) => text.toUpperCase().replace(/\s+/g, "");
const words = (text) => text.toUpperCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const digitRuns = (text) => text.match(/\d+/g) ?? [];

/**
 * How many letters of `row` must change for it to stand somewhere in `text`: the fewest edits against any run of
 * it, so a row cut at either end costs nothing and a misread letter costs one.
 */
function editsWithin(row, text) {
  let before = new Array(text.length + 1).fill(0);
  for (let i = 1; i <= row.length; i++) {
    const now = [i];
    for (let j = 1; j <= text.length; j++)
      now[j] = Math.min(before[j] + 1, now[j - 1] + 1, before[j - 1] + (row[i - 1] === text[j - 1] ? 0 : 1));
    before = now;
  }
  return Math.min(...before);
}

/** A label's text as a row is held against it. */
const printed = (label) => ({
  text: squeezed(label.lines.map(({ text }) => text).join("")),
  words: new Set(label.lines.flatMap(({ text }) => words(text))),
  digits: label.lines.flatMap(({ text }) => digitRuns(text)),
});

/**
 * Whether one row as read is of the label: every number in it stands in a number of the label (a misread digit
 * could as well be another label's), and its letters are the label's: at least three quarters of a row of six or
 * more, a run of the label's text; every word of a shorter one.
 */
function ofLabel(row, { text, words: known, digits }) {
  if (!digitRuns(row).every((run) => digits.some((one) => one.includes(run)))) return false;
  const said = squeezed(row);
  if (said.length < SHORT) return words(row).every((word) => known.has(word));
  return 1 - editsWithin(said, text) / said.length >= ALIKE;
}

const ROW_KEYS = ["text", "box", "tilt", "id", "page", "confidence", "others"];
const OTHER_KEYS = ["text", "confidence", "item"];
const HEADER_KEYS = ["appCommit", "reader"];
const READER_KEYS = ["system", "phone", "level", "frame", "scale"];
const RECORDING_KEYS = ["kind", "version", "day", "header", "frames", "reads", "code"];
/** A name of a build, a system or a phone: no room for a label's words. */
const plain = (value) =>
  typeof value === "number" || (typeof value === "string" && /^[\w.,+-]{0,40}$/.test(value));
const only = (object, keys) => Object.keys(object).every((key) => keys.includes(key));
const numbers = (object) =>
  typeof object === "object" &&
  object !== null &&
  Object.values(object).every((one) => typeof one === "number");

/** A row with nothing but what a row is known to hold, its other readings held to the label as the row is. */
function bareRow(row, label) {
  const bare = Object.fromEntries(
    ROW_KEYS.filter((key) => key !== "others" && row[key] !== undefined).map((key) => [key, row[key]]),
  );
  const others = (Array.isArray(row.others) ? row.others : [])
    .filter(
      (other) =>
        typeof other?.text === "string" &&
        label &&
        other.text.split("\n").every((part) => ofLabel(part, label)),
    )
    .map((other) =>
      Object.fromEntries(
        OTHER_KEYS.filter((key) => other[key] !== undefined).map((key) => [key, other[key]]),
      ),
    );
  return others.length ? { ...bare, others } : bare;
}

/**
 * A recording as it may be committed: without what the phone read and what the person said of it (a printed
 * label's answers are the label's), without the browser's name, and each row with only what a row is known to hold.
 * Another reading the phone weighed stays only when it is of the label too.
 */
export function committedForm(recording) {
  const found = typeof recording.code === "string" ? printLabel(recording.code) : null;
  const label = found && printed(found);
  const { appCommit, reader } = recording.header ?? {};
  const header = {
    ...(plain(appCommit) && { appCommit }),
    ...(reader &&
      typeof reader === "object" && {
        reader: Object.fromEntries(
          READER_KEYS.filter((key) => reader[key] !== undefined).map((key) => [key, reader[key]]),
        ),
      }),
  };
  return {
    kind: recording.kind,
    version: recording.version,
    day: recording.day,
    ...(Object.keys(header).length && { header }),
    frames: recording.frames.map(({ at, text }) => ({
      at,
      text: {
        lines: text.lines.map((row) => bareRow(row, label)),
        barcodes: text.barcodes.map(({ kind, value }) => ({ kind, value })),
      },
    })),
    reads: recording.reads,
    ...(recording.code !== undefined && { code: recording.code }),
  };
}

/** Whether a recording's every part is known and plain: nothing an unknown property could carry a label's words in. */
function plainShape(recording) {
  if (!only(recording, RECORDING_KEYS)) return false;
  const { header = {} } = recording;
  if (!only(header, HEADER_KEYS) || (header.appCommit !== undefined && !plain(header.appCommit)))
    return false;
  const { reader = {} } = header;
  if (!only(reader, READER_KEYS)) return false;
  if (!Object.entries(reader).every(([key, value]) => (key === "frame" ? numbers(value) : plain(value))))
    return false;
  return recording.frames.every(
    (frame) => only(frame, ["at", "text"]) && only(frame.text, ["lines", "barcodes"]) && plainText(frame),
  );
}

const plainText = ({ text }) =>
  text.barcodes.every((code) => only(code, ["kind", "value"])) &&
  text.lines.every(
    (row) =>
      only(row, ROW_KEYS) &&
      (row.box === undefined || numbers(row.box)) &&
      ["tilt", "page", "confidence"].every((key) => row[key] === undefined || typeof row[key] === "number") &&
      (row.id === undefined || plain(row.id)) &&
      (row.others === undefined ||
        (Array.isArray(row.others) &&
          row.others.every(
            (other) =>
              only(other, OTHER_KEYS) &&
              typeof other.text === "string" &&
              typeof other.confidence === "number" &&
              (other.item === undefined || other.item === true),
          ))),
  );

/**
 * Whether a recording (one `parseRecording` took) holds a printed label of ours and nothing else: its code names
 * a print label; no barcode but that code is in any frame; every row, and every other reading of one, is of that
 * label (`ofLabel`); and neither what the phone read nor what the person said is left in, nor any property that
 * isn't known and plain. `why` says how many, never what.
 */
export function madeUp(recording) {
  if (recording.reading !== undefined || recording.states !== undefined)
    return { ok: false, why: "the phone's reading or the person's marks are still in it" };
  const found = typeof recording.code === "string" ? printLabel(recording.code) : null;
  if (!found) return { ok: false, why: "no printed code of ours" };
  if (!plainShape(recording)) return { ok: false, why: "a property that isn't a recording's own" };
  const codes = recording.frames.flatMap(({ text }) => text.barcodes);
  const strangers = codes.filter(({ kind, value }) => kind !== "code128" || value !== recording.code).length;
  if (strangers) return { ok: false, why: `${strangers} sightings of another barcode` };
  const label = printed(found);
  const judged = new Map();
  let rows = 0;
  let strange = 0;
  for (const { text } of recording.frames)
    for (const row of text.lines)
      for (const said of [row.text, ...(row.others ?? []).map((other) => other.text)].flatMap((one) =>
        one.split("\n"),
      )) {
        if (!judged.has(said)) judged.set(said, ofLabel(said, label));
        rows++;
        if (!judged.get(said)) strange++;
      }
  if (strange) return { ok: false, why: `${strange} of ${rows} rows are not of the printed label` };
  return { ok: true };
}
