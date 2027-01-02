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

/**
 * How a scan was recorded: as the app scans (`app`), or with its ending left out (`free`: no Done, no "all we can
 * read"). A recording from before there were two has none.
 */
export type RecordingMode = "app" | "free";

/** One thing that happened, in milliseconds from the screen's opening: `what`, and whatever tells it. */
export type RecordedEvent = { at: number; what: string; [more: string]: unknown };

/** How many names each list to read with held: more than the short one's once the long one was here (drugNames.ts). */
export type RecordedNames = { medicines: number; supplements: number };

/** One run of the reading: what the reader said and when it was read, in milliseconds from the first frame. */
export type RecordedRun = {
  frames: { at: number; text: ScanText }[];
  reads: number[];
  /** The first frame on the events' clock, which runs on while a scan that stopped rests. */
  framesFrom?: number;
  /** The first read at which it was known for a label: a turn's clock waits for that. Left out, from the start. */
  knownFrom?: number;
  /** The names it was read with, from the read at each time on. The first is what the run began with. */
  names?: (RecordedNames & { at: number })[];
  /** It began with the last views of the run before it, which another reader had read till then. */
  goesOn?: true;
  /** When the scan went on after it had stopped, right after the read at that time. */
  goneOn?: number[];
  /** A photo, a file or pasted words, read in the camera's place: then there are no frames. No replay plays it. */
  still?: { text: ScanText; photo: boolean };
};

/** What a recorded scan was read as, where the recording says: the app's own name for the kind. */
export type RecordedKind = "medicationLabel" | "nutritionLabel";

/**
 * One photo of the scan, in the order they came: when it was read and how it came (`live`, `taken`, `byItself`; what
 * the phone told of its light and lens, `told`), whether the light was on by then (`lit`), and the text off it, or
 * why there was none. Its picture is a file beside the recording (`photoFile`), which `sha256` proves whole.
 */
export type RecordedPhoto = {
  at: number;
  live: boolean;
  taken: boolean;
  byItself?: boolean;
  told?: object;
  lit: boolean | null;
  text: ScanText | null;
  why?: string;
  file: string;
  bytes: number;
  sha256: string;
};
const ENDINGS: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/heic": "heic" };
/** The name of a recording's photo beside it: the recording's own, and the photo's number from 1. */
export const photoFile = (id: string, n: number, type: string) => `${id}-${n}.${ENDINGS[type] ?? "jpg"}`;
/** A recording's photo, by its name. */
export const PHOTO_FILE = /^[0-9a-fA-F-]{36}-\d{1,3}\.(jpg|png|webp|heic)$/;

export type ScanRecording = RecordedRun & {
  kind: typeof RECORDING_KIND;
  version: number;
  /** The day of the scan where the phone was, "YYYY-MM-DD": a fill date is read against it. */
  day: string;
  header?: RecordingHeader;
  /**
   * Everything the reader said, when it said it, in milliseconds from the first frame. Rows and barcodes are kept
   * as given, with whatever else the reader sends of each.
   */
  frames: RecordedRun["frames"];
  /** When the scan was read, on the same clock. It stands while a scan that stopped rests. */
  reads: number[];
  mode?: RecordingMode;
  /** What `reading` and `states` are of. Left out, a medicine's label. */
  of?: RecordedKind;
  /** Every photo taken or picked, whatever the scan made of it, those before a start over too. */
  photos?: RecordedPhoto[];
  /** Runs dropped before this one (Start over, the app left), the oldest first: no replay plays them. */
  before?: RecordedRun[];
  /** What the screen did and what the person did, through the review: the light, the cues, the taps, corrections. */
  events?: RecordedEvent[];
  /** What the scan said at the end. Left out of a recording of a printed label: its code says what is right. */
  reading?: { values: Record<string, string>; unsure: string[]; doubt?: string[] };
  /** What the person said, a state for each field shown. Left out as `reading` is. */
  states?: Record<string, FieldState>;
  /** The printed code in view, when one was (packages/data, printLabels.fixture.ts). */
  code?: string;
};

/** The first printed code of ours among the barcodes, if any. */
export const codeIn = ({ barcodes }: ScanText) =>
  barcodes.find(({ kind, value }) => kind === "code128" && value.startsWith(PRINT_CODE_PREFIX))?.value;

/**
 * Keeps one scan. `fields`: the fields the screen shows, each of which gets a state. `see` and `readAt` take the
 * phone's own clock and answer the time kept, which is the one to give the reading itself: then a replay is the
 * phone's run exactly. A read before the first frame is no part of the scan, and answers null.
 *
 * `fresh`: the reading starts from nothing; what was kept so far is laid aside (`before`) once something new comes
 * into view, so a scan closed right after Done, or left, keeps its own. `opened`: when its screen opened, by the
 * same phone's clock, for `note`, which keeps what happened.
 */
export function recorder({
  day,
  fields,
  header,
  mode,
  opened = 0,
}: {
  day: string;
  fields: readonly string[];
  header?: RecordingHeader;
  mode?: RecordingMode;
  opened?: number;
}) {
  const newRun = (): RecordedRun => ({ frames: [], reads: [] });
  let run = newRun();
  const before: RecordedRun[] = [];
  const events: RecordedEvent[] = [];
  let start: number | null = null;
  let dropped = false;
  let goesOn = false;
  let code: string | undefined;
  /** The names there are now, and those the reading started with. */
  let names: RecordedNames | undefined;
  let namesFirst: RecordedNames | undefined;
  const layAside = () => {
    if (run.frames.length || run.still) before.push(run);
    run = newRun();
    start = null;
    code = undefined;
  };
  return {
    /** `wall`: the same moment by the clock of `note`, where `at` is one that stands while a scan rests. */
    see(text: ScanText, at: number, wall = at): number {
      if (dropped) layAside();
      if (dropped && goesOn && before.length) run.goesOn = true;
      dropped = false;
      if (start === null) {
        start = at;
        if (mode) {
          run.framesFrom = Math.round(wall - opened);
          if (namesFirst) run.names = [{ at: 0, ...namesFirst }];
        }
      }
      code ??= codeIn(text);
      run.frames.push({ at: at - start, text });
      return at - start;
    },
    /** `known`: it was known for a label by then. */
    readAt(at: number, known = true): number | null {
      if (start === null || dropped) return null;
      run.reads.push(at - start);
      if (mode && known) run.knownFrom ??= at - start;
      const had = run.names?.at(-1);
      if (had && names && (had.medicines !== names.medicines || had.supplements !== names.supplements))
        run.names!.push({ at: at - start, ...names });
      return at - start;
    },
    /** The scan had stopped, and goes on. */
    goOn(at: number) {
      if (start !== null && !dropped) (run.goneOn ??= []).push(at - start);
    },
    /** The names a read from now on is made with. */
    names({ medicines, supplements }: RecordedNames) {
      names = { medicines, supplements };
      namesFirst ??= names;
    },
    /** `last`: it starts from the last views of what was kept so far. */
    fresh(last = false) {
      dropped = true;
      goesOn = last;
      namesFirst = names;
    },
    /** A still was read: a run of its own. A code in it proves nothing of a scan, so none is kept. */
    still(text: ScanText, photo: boolean) {
      layAside();
      dropped = false;
      run.still = { text, photo };
    },
    note(at: number, what: string, more: object = {}) {
      events.push({ ...more, at: Math.round(at - opened), what });
    },
    /** The printed code seen so far. */
    code: () => code,
    /** The recording. `marks`: the fields the person tapped: a value they tapped is wrong, an empty field missing. `shown`: the fields, where only the end knows them. */
    finish(reading: Reading, marks: readonly string[], shown = fields): ScanRecording {
      const values = reading.values as Record<string, string | undefined>;
      const states = Object.fromEntries(
        shown.map((key): [string, FieldState] => {
          const marked = marks.includes(key);
          return [key, values[key] ? (marked ? "wrong" : "right") : marked ? "missing" : "empty"];
        }),
      );
      return {
        kind: RECORDING_KIND,
        version: RECORDING_VERSION,
        day,
        ...(header && { header }),
        ...(mode && { mode }),
        ...run,
        ...(before.length > 0 && { before }),
        ...(events.length > 0 && { events }),
        reading: {
          values: Object.fromEntries(Object.entries(values).filter(([, value]) => value)) as Record<
            string,
            string
          >,
          unsure: [...reading.unsure],
          ...(mode && { doubt: [...(reading.doubt ?? [])] }),
        },
        states,
        ...(code && { code }),
      };
    },
  };
}

/** What is wrong with the photos a recording names, each to be one of its own; null when nothing is. */
const wrongPhotos = (photos: unknown) =>
  Array.isArray(photos) &&
  photos.every(
    (one) =>
      isObject(one) &&
      isTime(one.at) &&
      typeof one.file === "string" &&
      PHOTO_FILE.test(one.file) &&
      isTime(one.bytes) &&
      typeof one.sha256 === "string" &&
      (one.text === null || (isObject(one.text) && wrongText(one.text) === null)),
  )
    ? null
    : "a photo with no time, file or checksum, or with text of another shape";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isTime = (value: unknown) => typeof value === "number" && Number.isFinite(value);
const STATES: readonly unknown[] = ["right", "wrong", "missing", "empty"] satisfies FieldState[];

/** What is wrong with one run's shape, in words that hold none of its text; null when nothing is. */
function wrongRun(value: Record<string, unknown>): string | null {
  if (!Array.isArray(value.frames) || !Array.isArray(value.reads)) return "no frames or no reads";
  if (!value.reads.every(isTime)) return "a read with no time";
  for (const from of [value.framesFrom, value.knownFrom])
    if (from !== undefined && !isTime(from)) return "a start with no time";
  if (value.goneOn !== undefined && !(Array.isArray(value.goneOn) && value.goneOn.every(isTime)))
    return "a going on with no time";
  if (
    value.names !== undefined &&
    !(
      Array.isArray(value.names) &&
      value.names.every(
        (one) => isObject(one) && isTime(one.at) && isTime(one.medicines) && isTime(one.supplements),
      )
    )
  )
    return "names with no time or no count";
  if (
    value.still !== undefined &&
    !(isObject(value.still) && isObject(value.still.text) && typeof value.still.photo === "boolean")
  )
    return "a still with no text, or that doesn't say if it is a photo";
  const texts = value.still ? [value.still.text] : [];
  for (const frame of value.frames as unknown[]) {
    if (!isObject(frame) || !isTime(frame.at) || !isObject(frame.text))
      return "a frame with no time or no text";
    texts.push(frame.text);
  }
  for (const text of texts as Record<string, unknown>[]) {
    const wrong = wrongText(text);
    if (wrong) return wrong;
  }
  return null;
}

function wrongText({ lines, barcodes }: Record<string, unknown>): string | null {
  if (!Array.isArray(lines) || !lines.every((row) => isObject(row) && typeof row.text === "string"))
    return "a row with no text";
  if (
    !Array.isArray(barcodes) ||
    !barcodes.every(
      (code) => isObject(code) && typeof code.value === "string" && typeof code.kind === "string",
    )
  )
    return "a barcode with no value or kind";
  return null;
}

/** What is wrong with a recording's shape, in words that hold none of its text; null when nothing is. */
function wrongShape(value: unknown): string | null {
  if (!isObject(value) || value.kind !== RECORDING_KIND) return "not a recording";
  if (value.version !== RECORDING_VERSION) return "a version this reader doesn't know";
  if (typeof value.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.day)) return "no day";
  if (value.header !== undefined && !isObject(value.header)) return "a header that is no object";
  const run = wrongRun(value);
  if (run) return run;
  if (value.mode !== undefined && value.mode !== "app" && value.mode !== "free")
    return "a mode that is neither of the two";
  if (value.of !== undefined && value.of !== "medicationLabel" && value.of !== "nutritionLabel")
    return "a kind this reader doesn't know";
  if (value.photos !== undefined) {
    const wrong = wrongPhotos(value.photos);
    if (wrong) return wrong;
  }
  if (value.before !== undefined) {
    if (!Array.isArray(value.before)) return "runs of another shape";
    for (const one of value.before as unknown[]) {
      const wrong = isObject(one) ? wrongRun(one) : "a run that is none";
      if (wrong) return wrong;
    }
  }
  if (
    value.events !== undefined &&
    !(
      Array.isArray(value.events) &&
      value.events.every((one) => isObject(one) && isTime(one.at) && typeof one.what === "string")
    )
  )
    return "an event with no time or name";
  if (value.reading !== undefined) {
    const { reading } = value;
    if (!isObject(reading) || !isObject(reading.values) || !Array.isArray(reading.unsure))
      return "a reading of another shape";
    if (!Object.values(reading.values).every((one) => typeof one === "string"))
      return "a value that is no text";
    for (const fields of [reading.unsure, reading.doubt === undefined ? [] : reading.doubt])
      if (!Array.isArray(fields) || !fields.every((one) => typeof one === "string"))
        return "an unsure field with no name";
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
