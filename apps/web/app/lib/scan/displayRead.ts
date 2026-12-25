import type { DisplayField, DisplayKind, DisplayUnit } from "@caretook/data/domain";

import { displayKind, nameDisplay } from "@caretook/data/domain";
import { useSyncExternalStore } from "react";
import { useFlag } from "~/lib/app-shell/flags";
import { askPicture, displayModelHere, dropPicture, holdPicture } from "~/lib/native/displayPhoto";
import { uprightJpeg } from "./displayPicture";

// A photo of a blood pressure cuff's, pulse oximeter's or thermometer's screen, read by the phone's own model:
// which kind it is (asked twice, a third time when the two differ), then its numbers (listed three times), named
// by the rules (displayNamer.ts in the data package), which offer a number only when all three lists agree.
// The picture is held by the phone only for the asks, and let go in every ending. Nothing here is kept, sent or
// logged, and nothing is saved: a reading goes to a check, beside its photo, first.

/** How many times the numbers are listed: every one must agree. */
export const LIST_ASKS = 3;

/** What the rules made of the answers: `look` are the fields left for the person; `unit` a temperature's. */
export type DisplayNamed = {
  values: Partial<Record<DisplayField, number>>;
  look: DisplayField[];
  unit?: DisplayUnit;
};

/**
 * What a read came to: a kind with its list answers (`null` for an ask that failed) and what they name; no kind
 * (the model couldn't say, so the person does), with no answers; or `failed` (the picture couldn't be read as
 * one, or no list ask answered).
 */
export type DisplayRead =
  | { kind: DisplayKind; answers: (string | null)[]; named: DisplayNamed }
  | { kind: null; answers: [] }
  | { failed: true };

/** The phone holds one picture: reads take their turn. */
let turn: Promise<unknown> = Promise.resolve();

async function read(picture: Blob, known: DisplayKind | undefined): Promise<DisplayRead> {
  let base64: string;
  try {
    base64 = await uprightJpeg(picture);
  } catch {
    return { failed: true };
  }
  try {
    if (!(await holdPicture(base64))) return { failed: true };
    let kind = known ?? null;
    if (!kind) {
      const kinds = [await askPicture("kind"), await askPicture("kind")];
      if (kinds[0]?.trim().toLowerCase() !== kinds[1]?.trim().toLowerCase())
        kinds.push(await askPicture("kind"));
      kind = displayKind(kinds);
      if (!kind) return { kind: null, answers: [] };
    }
    const answers: (string | null)[] = [];
    for (let ask = 0; ask < LIST_ASKS; ask += 1) answers.push(await askPicture("list"));
    if (answers.every((answer) => answer === null)) return { failed: true };
    return { kind, answers, named: nameDisplay(kind, answers) };
  } catch {
    return { failed: true };
  } finally {
    await dropPicture();
  }
}

/**
 * Reads a photo of a device's screen. With no `known` kind the model is asked which it is; with one (the form
 * says, or the person did) only the numbers are asked. It never throws.
 */
export function readDisplay(picture: Blob, known?: DisplayKind): Promise<DisplayRead> {
  const mine = turn.then(() => read(picture, known));
  turn = mine;
  return mine;
}

/** The same answers named as another kind, asking nothing: the person said the kind was wrong. */
export function namedAs(
  read: { answers: (string | null)[] },
  kind: DisplayKind,
): Extract<DisplayRead, { named: DisplayNamed }> {
  return { kind, answers: read.answers, named: nameDisplay(kind, read.answers) };
}

/** Whether the phone's own model is here: asked once, `undefined` until it has answered. */
let here: boolean | undefined;
let asked = false;
const watchers = new Set<() => void>();
const watchModel = (watcher: () => void) => {
  watchers.add(watcher);
  if (!asked) {
    asked = true;
    void displayModelHere().then((model) => {
      here = model;
      for (const one of watchers) one();
    });
  }
  return () => void watchers.delete(watcher);
};

/**
 * Can this phone scan a device's screen? Only with the switch on and the phone's own model here; false until the
 * phone has answered, and on every other phone and the web, where the reading is typed as ever.
 */
export function useCanScanDisplay(): boolean {
  const flag = useFlag("displayScan");
  const model = useSyncExternalStore(
    watchModel,
    () => here === true,
    () => false,
  );
  return flag && model;
}
