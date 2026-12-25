import { DISPLAY_ASKS, kindAnswersAgree } from "@caretook/data/domain";
import {
  DISPLAY_ANSWERS_ASKS,
  DISPLAY_ANSWERS_KIND,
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
    answers?: TextWay;
  }): Promise<{ pictures: number; waiting: string[] } | Failed>;
  picture(options: { folder: string; id: string }): Promise<{ data: string; device: string } | Failed>;
  keep(options: {
    folder: string;
    id: string;
    said: SetAnswers | TextAnswers;
    answers?: TextWay;
  }): Promise<{ ok: true } | Failed>;
  awake(options: { on: boolean }): Promise<void>;
};

/** The app's own reader, as lib/native/displayPhoto.ts gives it, and a clock in seconds. */
export type SetAsker = {
  hold(base64: string): Promise<boolean>;
  ask(what: "kind" | "list"): Promise<string | null>;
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

/**
 * Reads every picture of `folder` still to ask, the screen kept on from the start to whatever end: the kind
 * twice (a third time when those two differ, as the app asks) and the list three times, so both are scored on
 * every picture.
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
      const run = async (what: "kind" | "list"): Promise<SetRun> => {
        const from = asker.now();
        const text = await asker.ask(what);
        const seconds = asker.now() - from;
        return text === null ? { failed: true, seconds } : { text, seconds };
      };
      const kindRuns: SetRun[] = [];
      const listRuns: SetRun[] = [];
      try {
        if (!(await asker.hold(picture.data))) {
          done.unread += 1;
          continue;
        }
        for (let ask = 0; ask < DISPLAY_ASKS.kind; ask += 1) kindRuns.push(await run("kind"));
        // As the app does: once more when those differ, so the scorer has the answer the app would have had.
        if (!kindAnswersAgree(kindRuns.map((one) => ("text" in one ? one.text : null))))
          kindRuns.push(await run("kind"));
        for (let ask = 0; ask < DISPLAY_ASKS.list; ask += 1) listRuns.push(await run("list"));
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
/** Which read of a page: cut to the app's size as the app does (`text`), or the picture as it is (`full.text`). */
export type TextWay = "text" | "full.text";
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
      hooks.say(`Page ${skipped + index + 1} of ${first.pictures}${way === "text" ? "" : ", full size"}`);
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
