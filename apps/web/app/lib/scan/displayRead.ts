import type { DisplayField, DisplayKind, DisplayUnit } from "@caretook/data/domain";

import { DISPLAY_ASKS, displayKind, kindAnswersAgree, nameDisplay } from "@caretook/data/domain";
import { useSyncExternalStore } from "react";
import type { FlagName } from "~/lib/app-shell/flags";

import { useFlag } from "~/lib/app-shell/flags";
import type { DisplayModel } from "~/lib/native/displayPhoto";

import { askPicture, displayModel, dropPicture, holdPicture } from "~/lib/native/displayPhoto";
import { uprightJpeg } from "./displayPicture";
import { readSteps, scanStep } from "./stepLog";

// A photo of a blood pressure cuff's, pulse oximeter's, thermometer's or scale's screen, read by the phone's own model:
// which kind it is (asked twice, a third time when the two differ), then its numbers (listed three times), named
// by the rules (displayNamer.ts in the data package), which offer a number only when all three lists agree.
// The picture is held by the phone only for the asks, and let go in every ending. Nothing here is kept, sent or
// logged, and nothing is saved: a reading goes to a check, beside its photo, first.

/** How many times the numbers are listed: every one must agree. */
export const LIST_ASKS = DISPLAY_ASKS.list;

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

export type ReadOptions = { known?: DisplayKind; kinds?: readonly DisplayKind[] };

/** The phone holds one picture: reads take their turn. */
let turn: Promise<unknown> = Promise.resolve();

async function read(picture: Blob, { known, kinds }: ReadOptions): Promise<DisplayRead> {
  let base64: string;
  try {
    scanStep("upright-started");
    base64 = await uprightJpeg(picture);
    scanStep("upright-ended");
  } catch {
    scanStep("upright-failed");
    return { failed: true };
  }
  /** One ask, its start and end told (never its answer). */
  const asks = async (what: "kind" | "list") => {
    scanStep(what === "kind" ? "model-kind-started" : "model-list-started");
    const said = await askPicture(what);
    scanStep(what === "kind" ? "model-kind-ended" : "model-list-ended");
    return said;
  };
  try {
    scanStep("hold-started");
    if (!(await holdPicture(base64))) {
      scanStep("hold-failed");
      return { failed: true };
    }
    scanStep("hold-ended");
    let kind = known ?? null;
    if (!kind) {
      const said: (string | null)[] = [];
      for (let ask = 0; ask < DISPLAY_ASKS.kind; ask += 1) said.push(await asks("kind"));
      if (!kindAnswersAgree(said)) said.push(await asks("kind"));
      kind = displayKind(said);
      if (!kind || (kinds && !kinds.includes(kind))) {
        readSteps(null, 0, 0);
        return { kind: null, answers: [] };
      }
    }
    const answers: (string | null)[] = [];
    for (let ask = 0; ask < LIST_ASKS; ask += 1) answers.push(await asks("list"));
    if (answers.every((answer) => answer === null)) {
      scanStep("read-failed");
      return { failed: true };
    }
    const named = nameDisplay(kind, answers);
    const numbers = Object.keys(named.values);
    readSteps(kind, numbers.length, numbers.filter((name) => named.look.includes(name as never)).length);
    return { kind, answers, named };
  } catch {
    scanStep("read-failed");
    return { failed: true };
  } finally {
    await dropPicture();
    scanStep("read-ended");
  }
}

/**
 * Reads a photo of a device's screen. With no `known` kind the model is asked which it is; with one (the form
 * says, or the person did) only the numbers are asked. A kind the model names that is not among `kinds` (the
 * ones switched on here) is as none. It never throws.
 */
export function readDisplay(picture: Blob, options: ReadOptions = {}): Promise<DisplayRead> {
  const mine = turn.then(() => read(picture, options));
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

/** Whether the phone's own model is here, and why not: asked once, `undefined` until it has answered. */
let here: DisplayModel | undefined;
let asked = false;
const watchers = new Set<() => void>();
const watchModel = (watcher: () => void) => {
  watchers.add(watcher);
  if (!asked) {
    asked = true;
    void displayModel().then((model) => {
      here = model;
      for (const one of watchers) one();
    });
  }
  return () => void watchers.delete(watcher);
};

/** Each kind's own switch. */
const SWITCHES = {
  cuff: "cuffScan",
  oximeter: "oximeterScan",
  thermometer: "thermometerScan",
  scale: "scaleScan",
} as const satisfies Record<DisplayKind, FlagName>;
const NO_KINDS: readonly DisplayKind[] = [];
/** One list per set of kinds, so a screen that reads it is not drawn again for nothing. */
const lists = new Map<string, readonly DisplayKind[]>();

/** The kinds whose switch is on, whatever the phone. */
function useSwitched(): DisplayKind[] {
  const on: Record<DisplayKind, boolean> = {
    cuff: useFlag(SWITCHES.cuff),
    oximeter: useFlag(SWITCHES.oximeter),
    thermometer: useFlag(SWITCHES.thermometer),
    scale: useFlag(SWITCHES.scale),
  };
  return (Object.keys(SWITCHES) as DisplayKind[]).filter((kind) => on[kind]);
}
const useModel = () =>
  useSyncExternalStore(
    watchModel,
    () => here,
    () => undefined,
  );

/**
 * The kinds of device whose screen this phone can scan: those whose switch is on, and only with the phone's own
 * model here. None until the phone has answered, and on every other phone and the web, where a reading is typed
 * as ever.
 */
export function useDisplayKinds(): readonly DisplayKind[] {
  const kinds = useSwitched();
  const model = useModel();
  if (!model?.model) return NO_KINDS;
  const key = kinds.join();
  const list = lists.get(key) ?? kinds;
  lists.set(key, list);
  return list;
}

/** Can this phone scan any device's screen? */
export const useCanScanDisplay = (): boolean => useDisplayKinds().length > 0;

/**
 * Why this iPhone can't scan a device's screen, where saying so helps a person: `update` (a newer iOS has the
 * model), `unsupported` (this phone never will) or `off` (it can, and Apple Intelligence is switched off).
 * Nothing where it can, where no kind is switched on, on Android and the web, and where the model is still on
 * its way. It is asked of the phone
 * each time the app opens and kept nowhere.
 */
export function useDisplayMissing(): "update" | "unsupported" | "off" | null {
  const switched = useSwitched().length > 0;
  const model = useModel();
  if (!switched || !model || model.model) return null;
  if (model.why === "off") return "off";
  return model.why === "system" ? "update" : model.why === "phone" ? "unsupported" : null;
}
