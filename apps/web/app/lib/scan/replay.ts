import type { Reading, ScanTarget, ScanText } from "@caretook/data/domain";
import type { FixtureLabel } from "@caretook/data/scan-labels";
import type { ScanRecording } from "./recording";

import { cueStep, hasEnough, NOT_CUED, scanTokens, scanWords } from "@caretook/data/domain";
import { liveReading } from "./liveReading";
import { scoreField } from "./scoreScan";

// A recording run again through the reading as it is at this commit: the frames and the reads the phone had, in
// the order and at the times it had them. Pure: no clock, no file.

/**
 * A field after a replay. Of a printed label, against the label's own fields: `right`, `empty` or `wrong`. Of any
 * other, against what the person said of the phone's reading:
 * - a value they left as right: `right` while it reads the same, `empty` when nothing is read, else `wrong`;
 * - a value they marked wrong: `wrong` while it reads the same, `empty` when nothing is read, else `changed`: a
 *   different value isn't a right one until they look;
 * - an empty field they marked as on the label: `missed` while empty, else `filled`;
 * - an empty field: `empty` while empty, else `filled`.
 */
export type ReplayVerdict = "right" | "wrong" | "empty" | "changed" | "missed" | "filled";

export type FieldResult = {
  verdict: ReplayVerdict;
  /** The replayed reading marked the field as one to check: left unsure, or filled with a "?". */
  unsure: boolean;
  /** The first read at which the field held the value it ended with, in milliseconds from the first frame. */
  filledAt: number | null;
  /** The first read at which the field held any value: earlier than `filledAt` when the value changed after. */
  firstAt: number | null;
};

/** A later judgement of a recording's fields, kept beside the recordings and apart from what the person said. */
export type Marks = Record<string, "wrong" | "missing">;

/** The recording as judged: a mark of `wrong` on a value read, of `missing` on a field left empty. */
export const withMarks = (recording: ScanRecording, marks: Marks | undefined): ScanRecording =>
  !marks || !recording.states
    ? recording
    : {
        ...recording,
        states: Object.fromEntries(
          Object.entries(recording.states).map(([key, state]) => {
            const mark = marks[key];
            const fits = mark === "wrong" ? state === "right" : mark === "missing" && state === "empty";
            return [key, fits && mark ? mark : state];
          }),
        ),
      };

export type ReplayResult = {
  reading: Reading;
  fields: Record<string, FieldResult>;
  /** The first value each field showed: the person saw it before the one it ended with. */
  shownFirst: Record<string, string>;
};

export const said = (text: string) => scanTokens(text).join(" ");

function verdictOf(
  state: string | undefined,
  recorded: string | undefined,
  value: string | undefined,
): ReplayVerdict {
  const same = !!value && !!recorded && said(value) === said(recorded);
  if (state === "right") return same ? "right" : value ? "wrong" : "empty";
  // A value marked wrong may be off by a mark alone: only the very same text is still that wrong value.
  if (state === "wrong") return value && value === recorded ? "wrong" : value ? "changed" : "empty";
  if (state === "missing") return value ? "filled" : "missed";
  return value ? "filled" : "empty";
}

/** Each field's verdict of a reading: of a printed label's own fields (`label`), or of the recording's states. */
const verdictsOf = (
  recording: ScanRecording,
  fields: readonly { key: string; quiet?: true }[],
  { values }: Reading,
  label?: Pick<FixtureLabel, "fields">,
): [string, ReplayVerdict][] =>
  label
    ? fields
        .filter((field) => !field.quiet)
        .map(({ key }) => [key, scoreField(label.fields[key as keyof FixtureLabel["fields"]], values[key])])
    : Object.keys(recording.states ?? {}).map((key) => [
        key,
        verdictOf(recording.states?.[key], recording.reading?.values[key], values[key]),
      ]);

/** What a recording is read with: one target, or the one there was at a time (its names may come midway). */
export type TargetAt<T> = T | ((at: number) => T);
export const atTime = <T extends object>(target: TargetAt<T>): ((at: number) => T) =>
  typeof target === "function" ? target : () => target;

/**
 * Runs a recording through the reading. With `label` (a printed label's, by the recording's code) the fields are
 * scored against it; without, against the recording's own states. A target with a turn is read over it, on past
 * its end where the person, or a free record, went on.
 */
export function replay<Key extends string>(
  recording: ScanRecording,
  target: TargetAt<
    Pick<ScanTarget<Key>, "read" | "knowsWord" | "fields"> & Partial<Pick<ScanTarget<Key>, "turn">>
  >,
  label?: Pick<FixtureLabel, "fields">,
): ReplayResult {
  const targetAt = atTime(target);
  const live = liveReading<Key>(targetAt(0).knowsWord);
  const moments = momentsOf(recording);
  const last: Record<string, { value: string; since: number }> = {};
  const first: Record<string, number> = {};
  const shownFirst: Record<string, string> = {};
  for (const { at, frame, on } of moments) {
    if (frame) {
      live.see(frame.text, at);
      continue;
    }
    if (on) {
      live.goOn();
      continue;
    }
    const { values } = live.read(targetAt(at), at, isKnown(recording, at)) as Reading;
    for (const [key, value] of Object.entries(values)) {
      if (!value) continue;
      first[key] ??= at;
      shownFirst[key] ??= value;
      if (last[key]?.value !== value) last[key] = { value, since: at };
    }
  }
  const reading = live.final() as Reading;
  const fields = Object.fromEntries(
    verdictsOf(recording, targetAt(0).fields, reading, label).map(([key, verdict]): [string, FieldResult] => {
      const value = reading.values[key];
      const filledAt = value && last[key]?.value === value ? last[key].since : null;
      const firstAt = value ? (first[key] ?? null) : null;
      const unsure = reading.unsure.includes(key) || !!reading.doubt?.includes(key);
      return [key, { verdict, unsure, filledAt, firstAt }];
    }),
  );
  return { reading, fields, shownFirst };
}

/** A recording's scan around its word to stop: keys and times only, never a value. */
export type BandResult = {
  /** The first read at which every needed field stood filled with no doubt. */
  greenAt: number | null;
  /** The first read at which it said Done is ready with something still unread: it reads on. */
  readyAt: number | null;
  /** The read at which the scan said to stop, and its word: there it reads no more. */
  band: { at: number; cue: "enough" } | null;
  /** Fields that stood clean at `greenAt` and at a later read were in doubt, their value the same. */
  dropped: string[];
  /** Fields whose value at the recording's last read is another than at the band: what stopping there keeps out. */
  changedAfter: string[];
  /** The refills and the number (`wanted`) still empty at the band, that the recording shows later. */
  unread: string[];
  /** Those empty at the band that the recording never shows: it can't tell whether the label has them. */
  neverShown: string[];
  /** What is handed over: each field's verdict at the band, or at the recording's end where nothing stopped it. */
  handed: Record<string, ReplayVerdict>;
  /** The recording's last read. */
  endedAt: number;
};

/** Whether the scan was known for a label at a read: one from before that was kept always was. */
export const isKnown = (recording: Pick<ScanRecording, "knownFrom" | "mode">, at: number) =>
  !recording.mode || (recording.knownFrom !== undefined && at >= recording.knownFrom);

/** The recording's frames and reads, and where it went on after a stop, in the order they came. */
export const momentsOf = (recording: Pick<ScanRecording, "frames" | "reads" | "goneOn">) =>
  [
    ...recording.frames.map((frame, i) => ({ at: frame.at, frame, on: false, order: i })),
    ...recording.reads.map((at, i) => ({ at, frame: null, on: false, order: recording.frames.length + i })),
    ...(recording.goneOn ?? []).map((at) => ({ at, frame: null, on: true, order: Number.MAX_SAFE_INTEGER })),
    // A frame and a read at one moment: the frame was there to be read, and the read is what it went on after.
  ].sort((a, b) => a.at - b.at || a.order - b.order);

/**
 * The same bottle scanned from its front: what the camera saw from the frame that brought the directions is played first,
 * and what it saw before them after. Null where they never came, or were there from the start. Every kept scan
 * began at the refills and the number, so none shows on its own what a scan begun at the front does.
 */
export function frontFirst<Key extends string>(
  recording: ScanRecording,
  target: Pick<ScanTarget<Key>, "read" | "knowsWord" | "fields">,
): ScanRecording | null {
  const live = liveReading<Key>(target.knowsWord);
  let from = 0;
  let shown = 0;
  for (const { at, frame, on } of momentsOf(recording)) {
    if (frame) {
      live.see(frame.text, at);
      shown = at;
    } else if (!on && (live.read(target, at).values as Record<string, string>).directions !== undefined) {
      from = shown;
      break;
    }
  }
  if (from <= 0) return null;
  const end = Math.max(...recording.reads, ...recording.frames.map(({ at }) => at)) + 1;
  const turned = (at: number) => (at >= from ? at - from : at + end - from);
  return {
    ...recording,
    frames: recording.frames.map((frame) => ({ ...frame, at: turned(frame.at) })).sort((a, b) => a.at - b.at),
    reads: recording.reads.map(turned).sort((a, b) => a - b),
  };
}

/**
 * Runs a recording through the reading and the cue's own clock, past its word to stop, as a scan that never
 * stopped would have gone on: what scanning on would have unsettled.
 */
export function replayBand<Key extends string>(
  recording: ScanRecording,
  target: Pick<ScanTarget<Key>, "read" | "knowsWord" | "fields">,
  label?: Pick<FixtureLabel, "fields">,
): BandResult {
  const live = liveReading<Key>(target.knowsWord);
  const moments = momentsOf(recording);
  let view: ScanText = { lines: [], barcodes: [] };
  let cued = NOT_CUED;
  let greenAt: number | null = null;
  let readyAt: number | null = null;
  let green: Reading<Key> | null = null;
  let band: BandResult["band"] = null;
  let atBand: Reading<Key> | null = null;
  let last: Reading<Key> = { values: {}, unsure: [] };
  const dropped = new Set<string>();
  for (const { at, frame, on } of moments) {
    if (frame) {
      live.see(frame.text, at);
      view = frame.text;
      continue;
    }
    if (on) continue;
    last = live.read(target, at);
    if (green)
      for (const key of Object.keys(green.values) as Key[])
        if (
          !green.doubt?.includes(key) &&
          last.doubt?.includes(key) &&
          last.values[key] === green.values[key]
        )
          dropped.add(key);
    if (!green && hasEnough(target.fields, last)) [greenAt, green] = [at, last];
    const step = cueStep(target.fields, last, cued, at, scanWords(view));
    if (step.shows === "ready") readyAt ??= at;
    cued = step.cued;
    if (!band && step.shows === "enough") {
      band = { at, cue: step.shows };
      atBand = last;
    }
  }
  const keys = new Set([...Object.keys(atBand?.values ?? {}), ...Object.keys(atBand ? last.values : {})]);
  const changedAfter = [...keys].filter((key) => atBand!.values[key as Key] !== last.values[key as Key]);
  const handed = (atBand ?? last) as Reading;
  const empty = target.fields
    .filter(({ key, wanted }) => wanted && atBand && atBand.values[key] === undefined)
    .map(({ key }) => key as string);
  const shows = (key: string) => (last as Reading).values[key] !== undefined;
  return {
    greenAt,
    readyAt,
    band,
    dropped: [...dropped],
    changedAfter,
    unread: empty.filter(shows),
    neverShown: empty.filter((key) => !shows(key)),
    handed: Object.fromEntries(
      verdictsOf(recording, target.fields, handed, label).map(([key, verdict]) => [key, verdict]),
    ),
    endedAt: recording.reads.at(-1) ?? 0,
  };
}

/** A recording's one turn (`turnStep`): keys, times and verdicts; the reading only for whoever scores it here. */
export type TurnResult = {
  /** The read at which the scan decided, and why; null where the recording ran out before. */
  decided: { at: number; why: "held" | "limit" } | null;
  /** The reading at the decision, or at the recording's end. */
  reading: Reading;
  fields: Record<string, { verdict: ReplayVerdict; unsure: boolean }>;
  /** The recording's last read. */
  endedAt: number;
};

/**
 * Runs a recording through a target's one turn, as a live scan does, to its decision. Times are from the
 * recording's first frame, as everywhere here.
 */
export function replayTurn<Key extends string>(
  recording: ScanRecording,
  target: TargetAt<Pick<ScanTarget<Key>, "read" | "knowsWord" | "fields" | "turn">>,
  label?: Pick<FixtureLabel, "fields">,
): TurnResult {
  const targetAt = atTime(target);
  const live = liveReading<Key>(targetAt(0).knowsWord);
  let decided: TurnResult["decided"] = null;
  for (const { at, frame, on } of momentsOf(recording)) {
    if (frame) {
      live.see(frame.text, at);
      continue;
    }
    if (on) continue;
    live.read(targetAt(at), at, isKnown(recording, at));
    const turn = live.turn();
    if (turn?.phase !== "decided") continue;
    decided = { at, why: turn.why! };
    break;
  }
  const reading = live.final() as Reading;
  return {
    decided,
    reading,
    fields: Object.fromEntries(
      verdictsOf(recording, targetAt(0).fields, reading, label).map(([key, verdict]) => [
        key,
        { verdict, unsure: !!reading.doubt?.includes(key) },
      ]),
    ),
    endedAt: recording.reads.at(-1) ?? 0,
  };
}

/** One recording's result, by its file name. `values`: what was read, only for a report that may show it. */
export type Replayed = {
  name: string;
  fields: Record<string, FieldResult>;
  values?: Record<string, string | undefined>;
  shownFirst?: Record<string, string>;
};

/** A run as it is kept to compare with a later one: verdicts, marks and times, never a value. */
export type SavedRun = { recordings: Record<string, Record<string, FieldResult>> };
export const savedRun = (results: readonly Replayed[]): SavedRun => ({
  recordings: Object.fromEntries(
    results.map(({ name, fields }) => [
      name,
      Object.fromEntries(
        Object.entries(fields).map(([key, { verdict, unsure, filledAt, firstAt }]) => [
          key,
          { verdict, unsure, filledAt, firstAt },
        ]),
      ),
    ]),
  ),
});

/**
 * The fields that read worse than a kept run of the same recording: one that was right and isn't, one that was
 * empty and is wrong, and one the kept run doesn't have.
 */
export const worseFields = (
  before: Record<string, ReplayVerdict> | undefined,
  now: Record<string, FieldResult>,
) =>
  Object.entries(now).flatMap(([key, { verdict }]) => {
    const was = before?.[key];
    const worse =
      !was || (was === "right" && verdict !== "right") || (was === "empty" && verdict === "wrong");
    return worse ? [`${key}: ${was ?? "no baseline"} -> ${verdict}`] : [];
  });

/** A wrong value the reading itself didn't mark as one to check: the kind that fails the gate. */
const unmarked = ({ verdict, unsure }: FieldResult) => verdict === "wrong" && !unsure;

export type Counts = {
  fields: number;
  /** Fields that ended with a value, whatever it is. */
  filled: number;
  right: number;
  wrongUnmarked: number;
  wrongMarked: number;
  /** Right values the reading marked as ones to check: each is a look the person didn't need to take. */
  rightMarked: number;
  empty: number;
  missed: number;
  newlyFilled: number;
  changed: number;
  /** When the last field that ended with a value got it, in milliseconds; null when none did. */
  lastFilledAt: number | null;
  /** When the last such field first held any value. */
  lastFirstAt: number | null;
};

export function countFields(fields: readonly FieldResult[]): Counts {
  const count = (test: (field: FieldResult) => boolean) => fields.filter(test).length;
  const times = fields.flatMap(({ filledAt }) => (filledAt === null ? [] : [filledAt]));
  const firsts = fields.flatMap(({ firstAt }) => (firstAt === null ? [] : [firstAt]));
  return {
    fields: fields.length,
    // By whether the replay gave a value, never by the verdict: a field rightly left empty is right, and empty.
    filled: count(({ filledAt }) => filledAt !== null),
    right: count(({ verdict }) => verdict === "right"),
    wrongUnmarked: count(unmarked),
    wrongMarked: count((field) => field.verdict === "wrong" && field.unsure),
    rightMarked: count((field) => field.verdict === "right" && field.unsure),
    empty: count(({ verdict }) => verdict === "empty"),
    missed: count(({ verdict }) => verdict === "missed"),
    newlyFilled: count(({ verdict }) => verdict === "filled"),
    changed: count(({ verdict }) => verdict === "changed"),
    lastFilledAt: times.length ? Math.max(...times) : null,
    lastFirstAt: firsts.length ? Math.max(...firsts) : null,
  };
}

/** The gate as the card first read: no wrong value left unmarked, and no changed one nobody has looked at. */
export const gatePassed = (results: readonly Pick<Replayed, "fields">[]) =>
  results.every(({ fields }) =>
    Object.values(fields).every((field) => !unmarked(field) && field.verdict !== "changed"),
  );

const CELL: Record<ReplayVerdict, string> = {
  right: "right",
  wrong: "WRONG",
  empty: "-",
  changed: "CHANGED",
  missed: "missed",
  filled: "filled",
};
const cell = (field: FieldResult | undefined) =>
  !field
    ? ""
    : field.unsure && (field.verdict === "wrong" || field.verdict === "right")
      ? `${field.verdict}?`
      : CELL[field.verdict];
const seconds = (ms: number | null) => (ms === null ? "-" : `${(ms / 1000).toFixed(1)}s`);
const countsLine = (counts: Counts) =>
  `filled ${counts.filled}/${counts.fields} (${counts.fields ? Math.round((100 * counts.filled) / counts.fields) : 0}%), last at ${seconds(counts.lastFilledAt)} (a first value by ${seconds(counts.lastFirstAt)}); ` +
  `right ${counts.right} (marked ${counts.rightMarked}), WRONG ${counts.wrongUnmarked}, wrong but marked ${counts.wrongMarked}, empty ${counts.empty}, ` +
  `missed ${counts.missed}, filled ${counts.newlyFilled}, changed ${counts.changed}`;
const all = (recordings: readonly Record<string, FieldResult>[]) =>
  countFields(recordings.flatMap((fields) => Object.values(fields)));

/**
 * The results as a table: a line a recording, a column a field, then the counts a recording and in all. Values
 * only when `show`. With `against` (an earlier run of the same recordings), both runs' counts and every field
 * whose verdict differs.
 */
export function replayReport(
  results: readonly Replayed[],
  { show = false, against }: { show?: boolean; against?: SavedRun } = {},
): string {
  const keys = [...new Set(results.flatMap(({ fields }) => Object.keys(fields)))];
  const rows = [
    ["recording", ...keys],
    ...results.map(({ name, fields }) => [name, ...keys.map((key) => cell(fields[key]))]),
  ];
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((row) => row[i]!.length)));
  const lines = rows.map((row) =>
    row
      .map((text, i) => text.padEnd(widths[i]!))
      .join("  ")
      .trimEnd(),
  );
  lines.push("");
  for (const { name, fields } of results)
    lines.push(`${name}: ${countsLine(countFields(Object.values(fields)))}`);
  lines.push(`in all (${results.length}): ${countsLine(all(results.map(({ fields }) => fields)))}`);
  const wrong = results.flatMap(({ name, fields }) =>
    Object.entries(fields).flatMap(([key, field]) =>
      field.verdict === "wrong" || field.verdict === "changed" ? [`${name}: ${key} ${cell(field)}`] : [],
    ),
  );
  if (wrong.length) lines.push("", "wrong or changed:", ...wrong);
  if (show) {
    lines.push("", "values (SCAN_REPLAY_SHOW):");
    for (const { name, fields, values, shownFirst } of results)
      for (const key of Object.keys(fields)) {
        lines.push(`${name}: ${key} = ${JSON.stringify(values?.[key] ?? null)}`);
        if (shownFirst?.[key] && shownFirst[key] !== values?.[key])
          lines.push(`${name}: ${key} at first = ${JSON.stringify(shownFirst[key])}`);
      }
  }
  if (against) {
    const before = results.flatMap(({ name }) =>
      against.recordings[name] ? [against.recordings[name]] : [],
    );
    const shared = results.filter(({ name }) => against.recordings[name]);
    lines.push("", `against the earlier run (${shared.length} recordings in both):`);
    lines.push(
      `earlier: ${countsLine(all(before))}`,
      `now:     ${countsLine(all(shared.map(({ fields }) => fields)))}`,
    );
    for (const { name, fields } of shared)
      for (const [key, field] of Object.entries(fields)) {
        const was = against.recordings[name]?.[key];
        if (was && cell(was) !== cell(field)) lines.push(`${name}: ${key} ${cell(was)} -> ${cell(field)}`);
      }
  }
  return lines.join("\n");
}
