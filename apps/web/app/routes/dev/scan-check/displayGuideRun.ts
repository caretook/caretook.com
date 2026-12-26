import type { DisplayKind } from "@caretook/data/domain";
import type { DisplayRead } from "~/lib/scan/displayRead";
import type { SetRun } from "./displaySetRun";

import {
  DISPLAY_ASKS,
  DISPLAY_ASKS_KEPT,
  displayKind,
  kindAnswersAgree,
  nameDisplay,
  thirdListOwed,
} from "@caretook/data/domain";
import { GUIDE_ANSWERS_ASKS, GUIDE_ANSWERS_KIND } from "./displaySetNames";

// The label check's camera guide, as a measure of two cuts from one still (B-3472): which device it is is asked
// of a WIDE cut, where the device's body shows, and the numbers of the outline's own TIGHT cut, where the screen
// is large. The tight cut is asked the kind too, so the two can be told apart afterwards on the Mac, and the
// numbers once more than the app asks, so a further ask's worth can be counted. Every answer is kept with its
// seconds.

/** The app's reader of a held picture, and a clock in seconds. */
export type GuideAsker = {
  hold(picture: Blob): Promise<boolean>;
  ask(what: "kind" | "list"): Promise<string | null>;
  drop(): Promise<void>;
  now(): number;
};

/** The numbers are listed this many times: one more than the app, as a set's read does. */
export const GUIDE_LIST_ASKS = 3;

export type GuideAnswers = {
  kind: typeof GUIDE_ANSWERS_KIND;
  asks: typeof GUIDE_ANSWERS_ASKS;
  /** Which device, asked of the wide cut; none where there was no wide cut (a photo from the phone's own camera). */
  wideKindRuns: SetRun[];
  /** The same question of the tight cut. */
  tightKindRuns: SetRun[];
  /** The numbers, of the tight cut. */
  listRuns: SetRun[];
  /** The device the guide went by, and what the app's rules made of the app's own count of list answers. */
  readAs: DisplayKind | null;
};

const texts = (runs: SetRun[]) => runs.map((one) => ("text" in one ? one.text : null));

/** The kind asks as a set's read keeps them: twice, and once more when those two differ. */
async function kindRuns(run: () => Promise<SetRun>): Promise<SetRun[]> {
  const runs: SetRun[] = [];
  for (let ask = 0; ask < DISPLAY_ASKS_KEPT.kind; ask += 1) runs.push(await run());
  if (!kindAnswersAgree(texts(runs))) runs.push(await run());
  return runs;
}

/**
 * Reads one photo's two cuts. The device is the wide cut's (the tight cut's where there is no wide one); a kind
 * outside `kinds` is as none. Answers what to keep, and the reading as the app's own reader would give it.
 */
export async function readGuide(
  asker: GuideAsker,
  cuts: { wide?: Blob; tight: Blob },
  kinds: readonly DisplayKind[],
): Promise<{ said: GuideAnswers; read: DisplayRead }> {
  const run = (what: "kind" | "list") => async (): Promise<SetRun> => {
    const from = asker.now();
    const text = await asker.ask(what).catch(() => null);
    const seconds = asker.now() - from;
    return text === null ? { failed: true, seconds } : { text, seconds };
  };
  let wideKindRuns: SetRun[] = [];
  let tightKindRuns: SetRun[] = [];
  const listRuns: SetRun[] = [];
  let held: boolean;
  if (cuts.wide) {
    try {
      if (await asker.hold(cuts.wide)) wideKindRuns = await kindRuns(run("kind"));
    } finally {
      await asker.drop();
    }
  }
  try {
    held = await asker.hold(cuts.tight);
    if (held) {
      tightKindRuns = await kindRuns(run("kind"));
      for (let ask = 0; ask < GUIDE_LIST_ASKS; ask += 1) listRuns.push(await run("list")());
    }
  } finally {
    await asker.drop();
  }
  // The app's own asks of the ones kept: the first kind answer, two lists and a third only where owed.
  const named = displayKind(texts(cuts.wide ? wideKindRuns : tightKindRuns).slice(0, DISPLAY_ASKS.kind));
  const readAs = named && kinds.includes(named) ? named : null;
  const said: GuideAnswers = {
    kind: GUIDE_ANSWERS_KIND,
    asks: GUIDE_ANSWERS_ASKS,
    wideKindRuns,
    tightKindRuns,
    listRuns,
    readAs,
  };
  const lists = texts(listRuns);
  const answers = lists.slice(
    0,
    readAs && !thirdListOwed(readAs, lists.slice(0, DISPLAY_ASKS.list))
      ? DISPLAY_ASKS.list
      : DISPLAY_ASKS.most,
  );
  if (!held || !answers.length || answers.every((one) => one === null))
    return { said, read: { failed: true } };
  if (!readAs) return { said, read: { kind: null, answers: [] } };
  return { said, read: { kind: readAs, answers, named: nameDisplay(readAs, answers) } };
}

/**
 * How sharp a picture is: the spread of its grey levels' second difference (a Laplacian's variance), over
 * `width` by `height` grey pixels. A blurred picture scores low; what counts as too low is for the kept photos
 * to say.
 */
export function sharpness(grey: Uint8Array | Uint8ClampedArray, width: number, height: number): number {
  let sum = 0;
  let squares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1)
    for (let x = 1; x < width - 1; x += 1) {
      const at = y * width + x;
      const edge = 4 * grey[at]! - grey[at - 1]! - grey[at + 1]! - grey[at - width]! - grey[at + width]!;
      sum += edge;
      squares += edge * edge;
      count += 1;
    }
  if (!count) return 0;
  const mean = sum / count;
  return Math.round((squares / count - mean * mean) * 10) / 10;
}

// The phone holds one picture at a time. One turn for the whole app, not one a screen: a guide left and opened
// again waits for the reads the last one started, so no photo is kept with another's answers (B-3967).
let turn: Promise<unknown> = Promise.resolve();

/** Runs a read once every read asked before it has ended, whichever screen asked; one that fails holds up none. */
export function inTurn<Result>(read: () => Promise<Result>): Promise<Result> {
  const mine = turn.then(read);
  turn = mine.catch(() => undefined);
  return mine;
}
