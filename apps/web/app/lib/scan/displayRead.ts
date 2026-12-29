import type { DisplayField, DisplayKind, DisplayUnit } from "@caretook/data/domain";

import { DISPLAY_ASKS, displayKind, nameDisplay, thirdListOwed } from "@caretook/data/domain";
import { useSyncExternalStore } from "react";
import type { FlagName } from "~/lib/app-shell/flags";

import { useFlag } from "~/lib/app-shell/flags";
import type { DisplayModel } from "~/lib/native/displayPhoto";

import { isNativeApp } from "~/lib/native/platform";
import { askPicture, displayModel, dropPicture, holdPicture } from "~/lib/native/displayPhoto";
import { uprightJpeg } from "./displayPicture";

// A photo of a blood pressure cuff's, pulse oximeter's, thermometer's or scale's screen, read by the phone's own model:
// which kind it is (asked once, and not at all where the place or the words round the screen say), then its
// numbers (listed twice, a third time where the rules ask for it: `thirdListOwed`), named by the rules
// (displayNamer.ts in the data package), which offer a number only when every list agrees.
// The picture is held by the phone only for the asks, and let go in every ending. Nothing here is kept, sent or
// logged, and nothing is saved: a reading goes to a check, beside its photo, first.

/** How many times the numbers are listed at most: every list must agree. */
export const LIST_ASKS = DISPLAY_ASKS.most;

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

/**
 * `known`: the place or the person says which device, and nothing asks. `seen`: the words round its screen
 * named it (a cuff's SYSTOLIC), so the kind is asked only if nothing of that kind is then named.
 */
export type ReadOptions = { known?: DisplayKind; seen?: DisplayKind | null; kinds?: readonly DisplayKind[] };

/** The phone holds one picture: reads take their turn. */
let turn: Promise<unknown> = Promise.resolve();

async function read(picture: Blob, { known, seen, kinds }: ReadOptions): Promise<DisplayRead> {
  let base64: string;
  try {
    base64 = await uprightJpeg(picture);
  } catch {
    return { failed: true };
  }
  try {
    if (!(await holdPicture(base64))) return { failed: true };
    /** The model's own word for the kind, of those read here. */
    const askKind = async () => {
      const said: (string | null)[] = [];
      for (let ask = 0; ask < DISPLAY_ASKS.kind; ask += 1) said.push(await askPicture("kind"));
      const kind = displayKind(said);
      return kind && (!kinds || kinds.includes(kind)) ? kind : null;
    };
    const byWords = !known && seen && (!kinds || kinds.includes(seen)) ? seen : null;
    let kind = known ?? byWords ?? (await askKind());
    if (!kind) return { kind: null, answers: [] };
    const answers: (string | null)[] = [];
    for (let ask = 0; ask < DISPLAY_ASKS.list; ask += 1) answers.push(await askPicture("list"));
    const third = async (as: DisplayKind) => {
      if (answers.length < LIST_ASKS && thirdListOwed(as, answers)) answers.push(await askPicture("list"));
    };
    await third(kind);
    if (answers.every((answer) => answer === null)) return { failed: true };
    let named = nameDisplay(kind, answers);
    // The words named a kind none of whose numbers the lists then give: the model is asked after all, and the
    // same lists named as what it says. Where it can't say, the words' kind stands, its numbers left to type.
    if (byWords && !Object.keys(named.values).length) {
      const said = await askKind();
      if (said && said !== kind) {
        kind = said;
        await third(kind);
        named = nameDisplay(kind, answers);
      }
    }
    return { kind, answers, named };
  } catch {
    return { failed: true };
  } finally {
    await dropPicture();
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

/**
 * Whether the phone's own model is here, and why not: asked once, `undefined` until it has answered. Asked again
 * each time the app comes back into view while the answer is one the person or the phone can change meanwhile
 * (Apple Intelligence switched off, its model still being fetched), so the scan is there without a restart.
 */
let here: DisplayModel | undefined;
let asked = false;
const watchers = new Set<() => void>();
const askModel = () =>
  void displayModel().then((model) => {
    here = model;
    for (const one of watchers) one();
  });
const mayChange = () => !!here && !here.model && (here.why === "off" || here.why === "notReady");
const watchModel = (watcher: () => void) => {
  watchers.add(watcher);
  if (!asked) {
    asked = true;
    askModel();
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && mayChange()) askModel();
      });
  }
  return () => void watchers.delete(watcher);
};

/** Each kind's own switch: whether this phone reads it for the person, where it can. */
const SWITCHES = {
  cuff: "cuffScan",
  oximeter: "oximeterScan",
  thermometer: "thermometerScan",
  scale: "scaleScan",
} as const satisfies Record<DisplayKind, FlagName>;
/** The kinds of device a person can scan, on every phone and the web: a kind no phone reads is typed from its photo. */
export const DEVICE_KINDS: readonly DisplayKind[] = Object.keys(SWITCHES) as DisplayKind[];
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
  return DEVICE_KINDS.filter((kind) => on[kind]);
}
/** Whether any device's switch is on: with none, no phone reads a screen, and nothing should say some do. */
export const useDisplaySwitched = () => useSwitched().length > 0;
const useModel = () =>
  useSyncExternalStore(
    watchModel,
    () => here,
    () => undefined,
  );

/**
 * The kinds of device whose numbers this phone reads for the person: those whose switch is on, and only with the
 * phone's own model here. None until the phone has answered, and on every other phone and the web: there the same
 * photos are taken and checked, and the person types the numbers (`DEVICE_KINDS`).
 */
export function useDisplayReads(): readonly DisplayKind[] {
  const kinds = useSwitched();
  const model = useModel();
  if (!model?.model) return NO_KINDS;
  const key = kinds.join();
  const list = lists.get(key) ?? kinds;
  lists.set(key, list);
  return list;
}

/**
 * Why this phone reads no device's screen, where saying so helps a person: `unsupported` (it never will: Android,
 * an older iPhone) or `website` (a browser, on a computer as well), said whatever is switched on; and only where a kind is switched on, since otherwise
 * mending it would read nothing, `update` (a newer iOS has the model), `off` (Apple Intelligence is switched off)
 * or `notReady` (the phone is still fetching the model). Nothing where the model is here, in an app built without
 * its kit, and until the phone has answered. It is asked of the phone each time the app opens and kept nowhere.
 */
export type DisplayMissing = "update" | "unsupported" | "website" | "off" | "notReady";
export function useDisplayMissing(): DisplayMissing | null {
  const switched = useSwitched().length > 0;
  const model = useModel();
  if (!model || model.model || model.why === "build") return null;
  if (model.why === "phone" || model.why === "none") return isNativeApp() ? "unsupported" : "website";
  if (!switched) return null;
  return model.why === "system" ? "update" : model.why;
}
