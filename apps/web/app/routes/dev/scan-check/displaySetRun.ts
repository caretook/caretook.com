import { DISPLAY_ANSWERS_ASKS, DISPLAY_ANSWERS_KIND, SET_KIND_ASKS, SET_LIST_ASKS } from "./displaySetNames";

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
  }): Promise<{ pictures: number; waiting: string[] } | Failed>;
  picture(options: { folder: string; id: string }): Promise<{ data: string; device: string } | Failed>;
  keep(options: { folder: string; id: string; answers: SetAnswers }): Promise<{ ok: true } | Failed>;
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
 * twice and the list three times, always, so both are scored on every picture.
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
        for (let ask = 0; ask < SET_KIND_ASKS; ask += 1) kindRuns.push(await run("kind"));
        for (let ask = 0; ask < SET_LIST_ASKS; ask += 1) listRuns.push(await run("list"));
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
        answers: {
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
