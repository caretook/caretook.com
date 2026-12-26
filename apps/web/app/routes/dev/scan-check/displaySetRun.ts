import type { ANSWER_FILES } from "./displaySetNames";

import { DISPLAY_ASKS_KEPT, kindAnswersAgree } from "@caretook/data/domain";
import {
  DISPLAY_ANSWERS_ASKS,
  DISPLAY_ANSWERS_KIND,
  SHEET_ANSWERS_ASKS,
  SHEET_ANSWERS_KIND,
  TEXT_ANSWERS_ASKS,
  TEXT_ANSWERS_KIND,
} from "./displaySetNames";

// The read of a set of display pictures by the app's own reader, a picture at a time: the label check's plugin
// hands each picture's file over (ios/App/App/DisplaySets.swift), the app's own plugin holds it and is asked
// (lib/native/displayPhoto.ts), and the answers go back to be written beside the picture for the Mac to score.
// The picture goes to the model as its file is. Nothing read is shown or kept here, only counts and seconds.

type Failed = { failed: string };
export type DisplaySetsPlugin = {
  pictures(options: {
    folder: string;
    kind: string;
    asks: string;
    answers?: TextWay | "sheet";
  }): Promise<{ pictures: number; waiting: string[] } | Failed>;
  picture(options: {
    folder: string;
    id: string;
  }): Promise<{ data: string; device: string; note?: Record<string, unknown> } | Failed>;
  keep(options: {
    folder: string;
    id: string;
    said: SetAnswers | TextAnswers | SheetAnswers;
    answers?: TextWay | "sheet";
  }): Promise<{ ok: true } | Failed>;
  awake(options: { on: boolean }): Promise<void>;
};

/** The app's own reader, as lib/native/displayPhoto.ts gives it, and a clock in seconds. */
export type SetAsker = {
  hold(base64: string): Promise<boolean>;
  ask(what: "kind" | "list"): Promise<string | null>;
  /** The label check's own asks with more told (B-3472): the kind with a few words a kind, the list told `device`. */
  hint?(what: "kind" | "list", device: string): Promise<string | null>;
  drop(): Promise<void>;
  now(): number;
};

/** One ask: what the model said and how long it took, or that it said nothing. */
export type SetRun = { text: string; seconds: number } | { failed: true; seconds: number };
export type SetAnswers = {
  kind: typeof DISPLAY_ANSWERS_KIND;
  asks: typeof DISPLAY_ANSWERS_ASKS;
  device: string;
  kindRuns: SetRun[];
  listRuns: SetRun[];
  /** The same picture asked with more told, `SET_HINT_ASKS` times each: today's wording against the new. */
  kindHintRuns?: SetRun[];
  listHintRuns?: SetRun[];
};

export type SetDone =
  | Failed
  | {
      pictures: number;
      /** Answered before this read, and not asked again. */
      skipped: number;
      read: number;
      /** Asks that came back with nothing. */
      failures: number;
      /** Pictures that couldn't be opened or held, or whose every ask failed: they wait for the next read. */
      unread: number;
      unwritten: number;
      seconds: number;
      /** The page was left before the end: the rest waits for the next read. */
      stopped: boolean;
    };

/** A set's list asks: one more than the app makes, so the scorer can still say what a further ask would buy. */
const SET_LIST_ASKS = 3;
/** How often a picture is asked each question with more told. */
export const SET_HINT_ASKS = 2;

/**
 * Reads every picture of `folder` still to ask, the screen kept on from the start to whatever end: the kind
 * twice (a third time when those two differ, as the app asks) and the list `SET_LIST_ASKS` times, so both are
 * scored on every picture.
 */
export async function readSet(
  plugin: DisplaySetsPlugin,
  asker: SetAsker,
  folder: string,
  hooks: { say(line: string): void; left(): boolean },
): Promise<SetDone> {
  await plugin.awake({ on: true }).catch(() => undefined);
  try {
    const first = await plugin.pictures({ folder, kind: DISPLAY_ANSWERS_KIND, asks: DISPLAY_ANSWERS_ASKS });
    if ("failed" in first) return first;
    const skipped = first.pictures - first.waiting.length;
    const done = { read: 0, failures: 0, unread: 0, unwritten: 0, seconds: 0 };
    let stopped = false;
    for (const [index, id] of first.waiting.entries()) {
      if ((stopped = hooks.left())) break;
      hooks.say(`Picture ${skipped + index + 1} of ${first.pictures}`);
      const picture = await plugin.picture({ folder, id });
      if ("failed" in picture) {
        // The folder gone: the same for every picture after.
        if (picture.failed !== "photo") return picture;
        done.unread += 1;
        continue;
      }
      const began = asker.now();
      const run = async (what: "kind" | "list", hinted = false): Promise<SetRun> => {
        const from = asker.now();
        const text = hinted ? ((await asker.hint?.(what, picture.device)) ?? null) : await asker.ask(what);
        const seconds = asker.now() - from;
        return text === null ? { failed: true, seconds } : { text, seconds };
      };
      const kindRuns: SetRun[] = [];
      const listRuns: SetRun[] = [];
      const kindHintRuns: SetRun[] = [];
      const listHintRuns: SetRun[] = [];
      try {
        if (!(await asker.hold(picture.data))) {
          done.unread += 1;
          continue;
        }
        for (let ask = 0; ask < DISPLAY_ASKS_KEPT.kind; ask += 1) kindRuns.push(await run("kind"));
        // Once more when those differ: kept, so a change to the app's asks can be scored without a new read.
        if (!kindAnswersAgree(kindRuns.map((one) => ("text" in one ? one.text : null))))
          kindRuns.push(await run("kind"));
        for (let ask = 0; ask < SET_LIST_ASKS; ask += 1) listRuns.push(await run("list"));
        for (let ask = 0; asker.hint && ask < SET_HINT_ASKS; ask += 1)
          kindHintRuns.push(await run("kind", true));
        for (let ask = 0; asker.hint && ask < SET_HINT_ASKS; ask += 1)
          listHintRuns.push(await run("list", true));
      } finally {
        await asker.drop();
      }
      const failures = [...kindRuns, ...listRuns].filter((one) => "failed" in one).length;
      // Nothing answered at all (the model away, the app behind another): asked again next time.
      if (failures === kindRuns.length + listRuns.length) {
        done.unread += 1;
        continue;
      }
      const kept = await plugin.keep({
        folder,
        id,
        said: {
          kind: DISPLAY_ANSWERS_KIND,
          asks: DISPLAY_ANSWERS_ASKS,
          device: picture.device,
          kindRuns,
          listRuns,
          ...(asker.hint ? { kindHintRuns, listHintRuns } : {}),
        },
      });
      done.read += 1;
      done.failures += failures;
      done.unwritten += "ok" in kept ? 0 : 1;
      done.seconds += asker.now() - began;
    }
    return { pictures: first.pictures, skipped, ...done, stopped };
  } finally {
    await plugin.awake({ on: false }).catch(() => undefined);
  }
}

/**
 * The app's still reader over one picture's file, as a photo from the camera roll goes (made ready, then read):
 * its whole answer as the phone gave it, or null when the file couldn't be made ready or the call threw.
 */
/**
 * Which read of a page: cut to the app's size as the app does (`text`), the picture as it is (`full.text`), or
 * the picture as it is by Apple's reader of documents, which answers tables as cells (`doc`).
 */
export type TextWay = Exclude<(typeof ANSWER_FILES)[number], "sheet">;
const WAY_SAID = { text: "", "full.text": ", full size", doc: ", as a document" } as const;
export type TextReader = { read(base64: string): Promise<Record<string, unknown> | null>; now(): number };
export type TextAnswers = {
  kind: typeof TEXT_ANSWERS_KIND;
  asks: typeof TEXT_ANSWERS_ASKS;
  seconds: number;
  /** The reader's answer, whole: its lines (text, box, tilt, confidence) and barcodes, or its `failed`. */
  read: Record<string, unknown>;
};

/**
 * Reads every page of `folder` still to read with the still reader, the screen kept on, and keeps each answer
 * under `way`'s name.
 */
export async function readTextSet(
  plugin: DisplaySetsPlugin,
  reader: TextReader,
  folder: string,
  hooks: { say(line: string): void; left(): boolean },
  way: TextWay = "text",
): Promise<SetDone> {
  await plugin.awake({ on: true }).catch(() => undefined);
  try {
    const mark = { folder, kind: TEXT_ANSWERS_KIND, asks: TEXT_ANSWERS_ASKS, answers: way } as const;
    const first = await plugin.pictures(mark);
    if ("failed" in first) return first;
    const skipped = first.pictures - first.waiting.length;
    const done = { read: 0, failures: 0, unread: 0, unwritten: 0, seconds: 0 };
    let stopped = false;
    for (const [index, id] of first.waiting.entries()) {
      if ((stopped = hooks.left())) break;
      hooks.say(`Page ${skipped + index + 1} of ${first.pictures}${WAY_SAID[way]}`);
      const picture = await plugin.picture({ folder, id });
      if ("failed" in picture) {
        if (picture.failed !== "photo") return picture;
        done.unread += 1;
        continue;
      }
      const began = reader.now();
      const read = await reader.read(picture.data).catch(() => null);
      const seconds = reader.now() - began;
      if (!read) {
        done.unread += 1;
        continue;
      }
      const kept = await plugin.keep({
        folder,
        id,
        said: { kind: TEXT_ANSWERS_KIND, asks: TEXT_ANSWERS_ASKS, seconds, read },
        answers: way,
      });
      done.read += 1;
      done.failures += "failed" in read ? 1 : 0;
      done.unwritten += "ok" in kept ? 0 : 1;
      done.seconds += seconds;
    }
    return { pictures: first.pictures, skipped, ...done, stopped };
  } finally {
    await plugin.awake({ on: false }).catch(() => undefined);
  }
}

/** The label check's own asker of a sheet's photo (ios/App/App/SheetRead.swift), and a clock in seconds. */
export type SheetAsker = {
  ask(options: {
    picture: string;
    question: string;
    top?: number;
    bottom?: number;
  }): Promise<{ text: string; width?: number; height?: number } | Failed>;
  now(): number;
};
export type SheetRun = { text: string; seconds: number } | { failed: string; seconds: number };
/** Every answer is kept, never only the agreed one: the Mac's scorer aligns and counts them. */
export type SheetAnswers = {
  kind: typeof SHEET_ANSWERS_KIND;
  asks: typeof SHEET_ANSWERS_ASKS;
  sheet: string;
  columns: string[];
  /** The whole sheet, asked `SHEET_ASKS` times, and the pixels the model was shown. */
  question: string;
  size: { width: number; height: number } | null;
  runs: SheetRun[];
  /** The same in strips, top to bottom, each a part of the sheet's height and asked as often. */
  strips: { top: number; bottom: number; question: string; runs: SheetRun[] }[];
};

export const SHEET_ASKS = 3;
/** A sheet's strips, as parts of its height: three, each overlapping the next, so a row cut by one is whole in another. */
export const SHEET_STRIPS: readonly (readonly [number, number])[] = [
  [0, 0.4],
  [0.3, 0.7],
  [0.6, 1],
];

/** What the model is asked of a sheet: its note's own `ask`, else a table's question from its columns; null with neither. */
export function sheetQuestion(note: Record<string, unknown> | undefined): string | null {
  if (typeof note?.ask === "string" && note.ask.trim()) return note.ask.trim();
  const columns = sheetColumns(note);
  if (!columns.length) return null;
  return (
    "This photo shows a printed table filled in by hand. Its columns, left to right, are: " +
    `${columns.join(", ")}. Write one line for each row that has handwriting, top to bottom: the row's cells ` +
    "in column order, separated by |. Write each cell exactly as it is written by hand; where a cell was " +
    "written over, write the last thing written. Leave an empty cell empty. Write can't read for a cell you " +
    "cannot read; never guess. Nothing else."
  );
}
const sheetColumns = (note: Record<string, unknown> | undefined): string[] =>
  Array.isArray(note?.columns) ? note.columns.filter((one): one is string => typeof one === "string") : [];
const stripQuestion = (question: string, at: number) =>
  `${question} This photo is one strip of the sheet (strip ${at + 1} of ${SHEET_STRIPS.length}, top to ` +
  "bottom): write only what this strip shows.";

/**
 * Reads every sheet of `folder` still to ask with the phone's own model, the screen kept on: the whole sheet
 * `SHEET_ASKS` times, then each strip as often, every answer kept with its seconds.
 */
export async function readSheetSet(
  plugin: DisplaySetsPlugin,
  asker: SheetAsker,
  folder: string,
  hooks: { say(line: string): void; left(): boolean },
): Promise<SetDone> {
  await plugin.awake({ on: true }).catch(() => undefined);
  try {
    const mark = { folder, kind: SHEET_ANSWERS_KIND, asks: SHEET_ANSWERS_ASKS, answers: "sheet" } as const;
    const first = await plugin.pictures(mark);
    if ("failed" in first) return first;
    const skipped = first.pictures - first.waiting.length;
    const done = { read: 0, failures: 0, unread: 0, unwritten: 0, seconds: 0 };
    let stopped = false;
    for (const [index, id] of first.waiting.entries()) {
      if ((stopped = hooks.left())) break;
      const picture = await plugin.picture({ folder, id });
      if ("failed" in picture) {
        if (picture.failed !== "photo") return picture;
        done.unread += 1;
        continue;
      }
      const question = sheetQuestion(picture.note);
      if (!question) {
        done.unread += 1;
        continue;
      }
      // A cut the Mac made is one place of a sheet already: asked whole, never in strips.
      const whole = picture.note?.whole === true;
      const total = SHEET_ASKS * (whole ? 1 : 1 + SHEET_STRIPS.length);
      const began = asker.now();
      let asked = 0;
      let givenUp = 0;
      let size: SheetAnswers["size"] = null;
      const run = async (ask: string, strip?: readonly [number, number]): Promise<SheetRun> => {
        asked += 1;
        hooks.say(
          `Sheet ${skipped + index + 1} of ${first.pictures}, ask ${asked} of ${total}` +
            (givenUp ? `; ${givenUp} given up for taking too long` : ""),
        );
        const from = asker.now();
        const said = await asker
          .ask({
            picture: picture.data,
            question: ask,
            ...(strip ? { top: strip[0], bottom: strip[1] } : {}),
          })
          .catch((): Failed => ({ failed: "failed" }));
        const seconds = asker.now() - from;
        if ("failed" in said) {
          givenUp += said.failed === "timeout" ? 1 : 0;
          return { failed: said.failed, seconds };
        }
        if (!strip && said.width && said.height) size = { width: said.width, height: said.height };
        return { text: said.text, seconds };
      };
      const runs: SheetRun[] = [];
      for (let ask = 0; ask < SHEET_ASKS; ask += 1) runs.push(await run(question));
      const strips: SheetAnswers["strips"] = [];
      // With no answer for the whole sheet for want of the model, the strips would say the same: not asked.
      const away = runs.every((one) => "failed" in one && one.failed === "unavailable");
      for (const [at, strip] of away || whole ? [] : SHEET_STRIPS.entries()) {
        const ask = stripQuestion(question, at);
        const stripRuns: SheetRun[] = [];
        for (let turn = 0; turn < SHEET_ASKS; turn += 1) stripRuns.push(await run(ask, strip));
        strips.push({ top: strip[0], bottom: strip[1], question: ask, runs: stripRuns });
      }
      const all = [...runs, ...strips.flatMap((strip) => strip.runs)];
      const failures = all.filter((one) => "failed" in one).length;
      // Nothing answered at all: asked again next time.
      if (failures === all.length) {
        done.unread += 1;
        continue;
      }
      const kept = await plugin.keep({
        folder,
        id,
        said: {
          kind: SHEET_ANSWERS_KIND,
          asks: SHEET_ANSWERS_ASKS,
          sheet: typeof picture.note?.sheet === "string" ? picture.note.sheet : "",
          columns: sheetColumns(picture.note),
          question,
          size,
          runs,
          strips,
        },
        answers: "sheet",
      });
      done.read += 1;
      done.failures += failures;
      done.unwritten += "ok" in kept ? 0 : 1;
      done.seconds += asker.now() - began;
    }
    return { pictures: first.pictures, skipped, ...done, stopped };
  } finally {
    await plugin.awake({ on: false }).catch(() => undefined);
  }
}

/**
 * Makes each folder on the phone (the plugin makes and guards a folder it is asked about), so the Mac can send.
 * Answers how many it could not make or guard: the Mac's send would refuse those.
 */
export async function makeFolders(plugin: DisplaySetsPlugin, folders: string[]): Promise<number> {
  let unmade = 0;
  for (const folder of folders)
    unmade += await plugin.pictures({ folder, kind: "", asks: "" }).then(
      (said) => ("failed" in said ? 1 : 0),
      () => 1,
    );
  return unmade;
}

/** What the label check says at its start when folders could not be made or guarded. */
export const unmadeLine = (unmade: number): string =>
  `${unmade} of the picture sets' folders couldn't be made or kept out of the phone's backups: ` +
  "nothing can be sent to them. Close the app and open it again.";

/** What a finished read says: counts only. */
export function doneLine(done: Exclude<SetDone, Failed>): string {
  const waits = done.pictures - done.skipped - done.read;
  return (
    (done.stopped ? "Stopped" : "Done") +
    ` in ${Math.round(done.seconds)} s: ${done.read} of ${done.pictures} pictures read now` +
    (done.skipped ? `, ${done.skipped} answered before` : "") +
    `, ${done.failures} asks without an answer` +
    (done.unread ? `, ${done.unread} pictures that couldn't be read` : "") +
    (done.unwritten ? `, ${done.unwritten} pictures whose answers couldn't be kept` : "") +
    (waits > 0 ? `. ${waits} still wait: tap again to go on.` : ". The answers are scored on your Mac.")
  );
}
