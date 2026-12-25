// The long read of the display try's kept photos by the phone's own model (ios/App/App/DisplayModel.swift), a
// photo a call, so that it can say where it is, wait while the app is away, and go on where it stopped: the
// phone says which photos are still to ask. Nothing read comes here, only counts and seconds.

export type Waiting = { photos: number; waiting: string[] } | { failed: string };
export type OneRead =
  | { answers: number; failures: number; broken: number; unwritten: boolean; seconds: number }
  | { failed: string };
export type DisplayModelPlugin = {
  awake(options: { on: boolean }): Promise<void>;
  waiting(options: { folder: string; runs: number }): Promise<Waiting>;
  readOne(options: { folder: string; id: string; runs: number }): Promise<OneRead>;
};

/** How long a photo took on the first phone (three runs of four questions), until this read has its own time. */
export const SECONDS_A_PHOTO = 22;

/** "Picture 9 of 23, about 4 min left". */
export function progressLine(at: number, total: number, secondsLeft: number): string {
  const left = secondsLeft < 60 ? "under a minute left" : `about ${Math.round(secondsLeft / 60)} min left`;
  return `Picture ${at} of ${total}, ${left}`;
}

export type ReadDone =
  | { failed: string }
  | {
      photos: number;
      /** Already answered before this read, and not asked again. */
      skipped: number;
      read: number;
      answers: number;
      failures: number;
      unwritten: number;
      /** Photos whose picture couldn't be opened. */
      unread: number;
      seconds: number;
      /** The page was left before the end: the rest waits for the next read. */
      stopped: boolean;
    };

export type ReadHooks = {
  say(line: string): void;
  /** Answers once the app is in front. */
  inFront(): Promise<void>;
  /** Whether the app was away since this was last asked. */
  wasAway(): boolean;
  /** Whether the page was left. */
  left(): boolean;
};

/**
 * Reads every photo of `folder` still to ask, the screen kept on from the start to whatever end. A photo whose
 * answers broke off while the app was away is read once more when it is back.
 */
export async function readAll(
  plugin: DisplayModelPlugin,
  folder: string,
  runs: number,
  hooks: ReadHooks,
): Promise<ReadDone> {
  await plugin.awake({ on: true }).catch(() => undefined);
  try {
    const first = await plugin.waiting({ folder, runs });
    if ("failed" in first) return first;
    const skipped = first.photos - first.waiting.length;
    const done = { read: 0, answers: 0, failures: 0, unwritten: 0, unread: 0, seconds: 0 };
    let stopped = false;
    for (const [index, id] of first.waiting.entries()) {
      for (let again = false; ; again = true) {
        await hooks.inFront();
        if ((stopped = hooks.left())) break;
        const each = done.read ? done.seconds / done.read : SECONDS_A_PHOTO;
        hooks.say(progressLine(skipped + index + 1, first.photos, each * (first.waiting.length - index)));
        hooks.wasAway();
        const one = await plugin.readOne({ folder, id, runs });
        if ("failed" in one) {
          // The model or the folder gone: the same for every photo after.
          if (one.failed !== "photo") return one;
          done.unread += 1;
          break;
        }
        if (one.broken && hooks.wasAway() && !again) continue;
        done.read += 1;
        done.answers += one.answers;
        done.failures += one.failures;
        done.unwritten += one.unwritten ? 1 : 0;
        done.seconds += one.seconds;
        break;
      }
      if (stopped) break;
    }
    return { photos: first.photos, skipped, ...done, stopped };
  } finally {
    await plugin.awake({ on: false }).catch(() => undefined);
  }
}
