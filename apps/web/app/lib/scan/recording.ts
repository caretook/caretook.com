import type { Reading, ScanText } from "@caretook/data/domain";

import { PRINT_CODE_PREFIX } from "@caretook/data/scan-print-labels";

// One scan as the phone's reader gave it, to run again through the reading at any commit (replay.ts). Made only
// by the label check's Record mode, never by Caretook itself. A recording of a real label never goes into the
// repo (scripts/scan-check/checkRecordings.mjs). Pure, and plain enough for Node to run as it is: the scripts
// read it too.

export const RECORDING_KIND = "caretook-scan-recording";
export const RECORDING_VERSION = 1;

/** What the person said of a field: `right` and `wrong` of a value read, `missing` of one the label has but none was read. */
export type FieldState = "right" | "wrong" | "missing" | "empty";

export type RecordingHeader = {
  /** The commit the check app was built from. */
  appCommit?: string;
  userAgent?: string;
  /** Which reader read, as the app says it (`CaptureReader`): the system, the phone, the camera's window. */
  reader?: object;
  [more: string]: unknown;
};

export type ScanRecording = {
  kind: typeof RECORDING_KIND;
  version: number;
  /** The day of the scan where the phone was, "YYYY-MM-DD": a fill date is read against it. */
  day: string;
  header?: RecordingHeader;
  /**
   * Everything the reader said, when it said it, in milliseconds from the first frame. Rows and barcodes are kept
   * as given, with whatever else the reader sends of each.
   */
  frames: { at: number; text: ScanText }[];
  /** When the scan was read, on the same clock. */
  reads: number[];
  /** What the scan said at the end. Left out of a recording of a printed label: its code says what is right. */
  reading?: { values: Record<string, string>; unsure: string[] };
  /** What the person said, a state for each field shown. Left out as `reading` is. */
  states?: Record<string, FieldState>;
  /** The printed code in view, when one was (packages/data, printLabels.fixture.ts). */
  code?: string;
};

/** The first printed code of ours among the barcodes, if any. */
const codeIn = ({ barcodes }: ScanText) =>
  barcodes.find(({ kind, value }) => kind === "code128" && value.startsWith(PRINT_CODE_PREFIX))?.value;

/**
 * Keeps one scan. `fields`: the fields the screen shows, each of which gets a state. `see` and `readAt` take the
 * phone's own clock and answer the time kept, which is the one to give the reading itself: then a replay is the
 * phone's run exactly. A read before the first frame is no part of the scan, and answers null.
 */
export function recorder({
  day,
  fields,
  header,
}: {
  day: string;
  fields: readonly string[];
  header?: RecordingHeader;
}) {
  const frames: ScanRecording["frames"] = [];
  const reads: number[] = [];
  let start: number | null = null;
  let code: string | undefined;
  return {
    see(text: ScanText, at: number): number {
      start ??= at;
      code ??= codeIn(text);
      frames.push({ at: at - start, text });
      return at - start;
    },
    readAt(at: number): number | null {
      if (start === null) return null;
      reads.push(at - start);
      return at - start;
    },
    /** The printed code seen so far. */
    code: () => code,
    /** The recording. `marks`: the fields the person tapped: a value they tapped is wrong, an empty field missing. */
    finish(reading: Reading, marks: readonly string[]): ScanRecording {
      const values = reading.values as Record<string, string | undefined>;
      const states = Object.fromEntries(
        fields.map((key): [string, FieldState] => {
          const marked = marks.includes(key);
          return [key, values[key] ? (marked ? "wrong" : "right") : marked ? "missing" : "empty"];
        }),
      );
      return {
        kind: RECORDING_KIND,
        version: RECORDING_VERSION,
        day,
        ...(header && { header }),
        frames,
        reads,
        reading: {
          values: Object.fromEntries(Object.entries(values).filter(([, value]) => value)) as Record<
            string,
            string
          >,
          unsure: [...reading.unsure],
        },
        states,
        ...(code && { code }),
      };
    },
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isTime = (value: unknown) => typeof value === "number" && Number.isFinite(value);
const STATES: readonly unknown[] = ["right", "wrong", "missing", "empty"] satisfies FieldState[];

/** What is wrong with a recording's shape, in words that hold none of its text; null when nothing is. */
function wrongShape(value: unknown): string | null {
  if (!isObject(value) || value.kind !== RECORDING_KIND) return "not a recording";
  if (value.version !== RECORDING_VERSION) return "a version this reader doesn't know";
  if (typeof value.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.day)) return "no day";
  if (value.header !== undefined && !isObject(value.header)) return "a header that is no object";
  if (!Array.isArray(value.frames) || !Array.isArray(value.reads)) return "no frames or no reads";
  if (!value.reads.every(isTime)) return "a read with no time";
  for (const frame of value.frames as unknown[]) {
    if (!isObject(frame) || !isTime(frame.at) || !isObject(frame.text))
      return "a frame with no time or no text";
    const { lines, barcodes } = frame.text;
    if (!Array.isArray(lines) || !lines.every((row) => isObject(row) && typeof row.text === "string"))
      return "a row with no text";
    if (
      !Array.isArray(barcodes) ||
      !barcodes.every(
        (code) => isObject(code) && typeof code.value === "string" && typeof code.kind === "string",
      )
    )
      return "a barcode with no value or kind";
  }
  if (value.reading !== undefined) {
    const { reading } = value;
    if (!isObject(reading) || !isObject(reading.values) || !Array.isArray(reading.unsure))
      return "a reading of another shape";
    if (!Object.values(reading.values).every((one) => typeof one === "string"))
      return "a value that is no text";
    if (!reading.unsure.every((one) => typeof one === "string")) return "an unsure field with no name";
  }
  if (value.states !== undefined) {
    if (!isObject(value.states) || !Object.values(value.states).every((state) => STATES.includes(state)))
      return "a state that is none of the four";
  }
  if (value.code !== undefined && typeof value.code !== "string") return "a code that is no text";
  return null;
}

/** A recording from a file's text, kept as it is (what the reader sent of a row stays), or why it is none. */
export function parseRecording(json: string): { recording: ScanRecording } | { error: string } {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { error: "not JSON" };
  }
  const error = wrongShape(value);
  return error ? { error } : { recording: value as ScanRecording };
}
