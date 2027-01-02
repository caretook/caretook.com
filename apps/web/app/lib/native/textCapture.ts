// Reading printed text with the phone (ios/App/App/TextCapture.swift, and
// Android's TextCapturePlugin): the live camera, a photo or a PDF in, lines of
// text and barcodes out (and a seam for a phone's own model to sort them). It knows
// nothing of what is read for. Screens call this, never the plugin.
//
// Nothing here logs what was read: an answer can be a label's text. A failure is its kind.

import type { ScanBarcode, ScanBox, ScanLine, ScanText } from "@caretook/data/domain";

import { level } from "@caretook/data/domain";

import { errorKind } from "../scan/errorKind";
import { isNativeApp, nativePlatform } from "./platform";

/** Why a capture didn't start, or ended by itself. */
export type CaptureFailure =
  | "cameraDenied"
  | "cameraRestricted"
  | "unsupported"
  /** The app went to the background. */
  | "left"
  /** Stopped before it had started. */
  | "stopped"
  | "failed";

/**
 * A photo's or a PDF's text. `pages`: how many a PDF has, `pagesRead` how many were read. `unread`: how many of
 * those are pictures of a page, which weren't read here. `drawn`: a PDF's pages were drawn and read as a photo
 * is, some or all.
 */
export type StillText = ScanText & { pages: number; pagesRead: number; unread?: number; drawn?: boolean };
/**
 * The pages of a PDF to read, by their indexes: `from`, up to and without `to`. `onPage` is told each page's own
 * number in the file, from 1, as it starts. `enough`: the person's Stop, which ends the reading after the page in
 * hand and keeps what was read; `pagesRead` then says how many that was.
 */
export type PdfRange = { from: number; to: number; onPage?: (page: number) => void; enough?: AbortSignal };

/**
 * Which reader read, for a recording's header: the phone's system and model, the reading's level, and the camera's
 * window in points with how many pixels a point is. Nothing of what was read. An older app's gives none.
 */
export type CaptureReader = {
  system?: string;
  phone?: string;
  level?: "fast" | "accurate";
  frame?: { width: number; height: number };
  scale?: number;
  /** The languages the reader was asked to read, as the phone names them ("en-US"). */
  languages?: string[];
};

/** Whether a scan wants the phone's light: on, off, or, chosen by nobody, on only where it is darker than `below`. */
export type CaptureLight = boolean | { below: number };

/** How bright the scan's camera found it (none: it can't say), what it was compared with, and whether that asks for the light. */
export type LightWeighed = { seen?: number; darkBelow: number; on: boolean };

/** A language the phone's reader can be asked for. */
export type ReadLanguage = "en" | "es";
/**
 * The languages a scan reads in, by the person's language setting and nothing else: English alone for English;
 * for Spanish, English and Spanish (most labels, lists and reports here are in English). Never guessed from
 * what is scanned.
 */
export const languagesFor = (setting: string | undefined): ReadLanguage[] =>
  setting?.toLowerCase().startsWith("es") ? ["en", "es"] : ["en"];
/** `languagesFor` the language on screen (`<html lang>`, which in the app is the setting's). */
const asked = () => languagesFor(globalThis.document?.documentElement.lang);

/** What a phone's model is asked for. */
export type SortField = { key: string; hint: string };
export type Sorted = { values: Record<string, string> } | { failed: string };

/** `light`: whether the phone has one to scan by, where it says (Android). */
export type CaptureAbility = { camera: boolean; model: boolean; light?: boolean } & CaptureReader;

type Failed = { failed: string };
type Seen = { lines: ScanLine[]; barcodes: ScanBarcode[] };
type Handle = { remove(): Promise<void> };
type TextCapturePlugin = {
  available(): Promise<CaptureAbility>;
  start(options: {
    window: ScanBox;
    fast: boolean;
    languages: ReadLanguage[];
  }): Promise<{ ok: true; reader?: CaptureReader } | Failed>;
  place(options: { window: ScanBox }): Promise<void>;
  stop(): Promise<void>;
  hold(): Promise<void>;
  resume(options: { light: boolean }): Promise<void>;
  /** It also says how it took the still (its stages' times, its lens): `Still.told`, for the label check's recorder. */
  photo(options: {
    words: boolean;
    itself: boolean;
  }): Promise<{ data: string; width: number; height: number; most?: boolean; near?: boolean } | Failed>;
  readPicture(options: { data: string; fast: boolean; languages: ReadLanguage[] }): Promise<Seen | Failed>;
  readPdf(options: {
    data: string;
    fast: boolean;
    languages: ReadLanguage[];
    pictures: number[];
    from?: number;
    to?: number;
  }): Promise<(Seen & { pages: number; pagesRead: number; drawn?: boolean }) | Failed>;
  /** Ends the reading of a PDF's further pages (`from`) after the page in hand; it answers with what it read. */
  stopPdf(): Promise<void>;
  openSettings(): Promise<void>;
  /** `light`: a single light tap. */
  buzz(options?: { kind: "light" }): Promise<void>;
  light(options: { on: boolean }): Promise<{ on: boolean }>;
  /** `darkBelow`: `light` only where it is darker than that. */
  settle(options: { light: boolean; darkBelow?: number }): Promise<{ on: boolean }>;
  /** Counts of a facts panel for a test build's own log: numbers alone, and nothing is kept in any other build. */
  noteFacts(counts: Record<string, number>): Promise<void>;
  /** How dark the last scan was found: in a try alone, nothing in any other build. */
  lastLook(): Promise<Partial<LightLook>>;
  sortText(options: { fields: SortField[]; text: string }): Promise<Sorted>;
  addListener(event: "text", fn: (seen: Seen) => void): Promise<Handle>;
  addListener(event: "ended", fn: (end: { why: string }) => void): Promise<Handle>;
  addListener(event: "light", fn: (light: { on: boolean }) => void): Promise<Handle>;
  /** The running camera's own photo is taken: the thing may move. An iPhone's alone. */
  addListener(event: "shot", fn: () => void): Promise<Handle>;
  addListener(event: "weighed", fn: (weighed: LightWeighed) => void): Promise<Handle>;
  addListener(event: "page", fn: (at: { page: number }) => void): Promise<Handle>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ TextCapture: TextCapturePlugin }> | undefined;
const loadCapture = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    TextCapture: registerPlugin<TextCapturePlugin>("TextCapture"),
  })));

/** The phone's own light beside the running scan, on or off. Answers whether it is on. */
export async function setLight(on: boolean): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    return (await (await loadCapture()).TextCapture.light({ on })).on;
  } catch (error) {
    // An app with no such call.
    console.warn("The phone's light didn't answer", errorKind(error));
    return false;
  }
}

/**
 * Settles the phone's light before a scan begins, and answers once it is, with whether it is on: a first word is
 * waited for, 1.5 seconds at most, and `below` turns it on only where the phone finds it darker than that. One that is on
 * stays on. It always answers: with no light to be had the scan begins without it. After the answer to one that
 * was wanted the phone says again what is in view (`onText`). `null`: this app has no such call, and says nothing.
 */
export async function settleLight(light: CaptureLight): Promise<boolean | null> {
  if (!isNativeApp()) return null;
  try {
    const { TextCapture } = await loadCapture();
    const asked = typeof light === "boolean" ? { light } : { light: true, darkBelow: light.below };
    return (await TextCapture.settle(asked)).on;
  } catch (error) {
    console.warn("The phone's light wasn't settled", errorKind(error));
    return null;
  }
}

/** How bright the last scan's camera found it (none: it couldn't say), and whether the light came on for it. */
export type LightLook = { seen?: number; on: boolean };

/** The last scan's, for the setting to say in a try; null in any other build, and before a scan. */
export async function lastLightLook(): Promise<LightLook | null> {
  if (!isNativeApp()) return null;
  try {
    const { on, seen } = await (await loadCapture()).TextCapture.lastLook();
    return on === undefined ? null : { on, seen };
  } catch (error) {
    console.warn("The last scan's brightness wasn't told", errorKind(error));
    return null;
  }
}

type Adds = (capture: TextCapturePlugin, live: () => boolean) => Promise<Handle>;
/** Listens until its end, which it gives back. */
function watch(add: Adds): () => void {
  let over = false;
  let handle: Handle | undefined;
  if (isNativeApp())
    loadCapture()
      .then(({ TextCapture }) => add(TextCapture, () => !over))
      .then(
        (added) => (over ? void added.remove() : void (handle = added)),
        (error: unknown) => console.warn("The phone's light isn't heard", errorKind(error)),
      );
  return () => {
    over = true;
    void handle?.remove();
  };
}

/** Told when the light goes on by itself (`settleLight`, or the same light back), or out. Gives back its end. */
export const watchLight = (told: (on: boolean) => void) =>
  watch((capture, live) => capture.addListener("light", ({ on }) => live() && told(on)));

/** Told as the running camera has its photo (`takeStill`, which answers a moment later). Gives back its end. */
export const watchShot = (told: () => void) =>
  watch((capture, live) => capture.addListener("shot", () => live() && told()));

/** Told how dark a scan was found, as the light is settled. Only the label check's build says it. */
export const watchWeighed = (told: (weighed: LightWeighed) => void) =>
  watch((capture, live) => capture.addListener("weighed", (weighed) => live() && told(weighed)));

const FAILURES: readonly string[] = [
  "cameraDenied",
  "cameraRestricted",
  "unsupported",
  "left",
  "stopped",
] satisfies CaptureFailure[];
const failureOf = (why: string): CaptureFailure =>
  FAILURES.includes(why) ? (why as CaptureFailure) : "failed";

/**
 * What this phone can do: read live with its camera, and sort text with a model
 * of its own. Neither on the web, or on a phone too old for its reader.
 */
export async function captureAbility(): Promise<CaptureAbility> {
  if (!isNativeApp()) return { camera: false, model: false };
  try {
    return await (await loadCapture()).TextCapture.available();
  } catch {
    // An app from before the reader was in it.
    return { camera: false, model: false };
  }
}

/** Can this phone scan? */
export const canCapture = async () => (await captureAbility()).camera;

/** Has this phone a light to scan by? Every iPhone has; an Android phone says, and many a tablet has none. */
export const hasLight = async () => nativePlatform() === "ios" || (await captureAbility()).light === true;

/** Rises with each start and stop, so a start still on its way knows it is over. */
let turn = 0;
let listeners: Handle[] = [];

const dropListeners = () => {
  for (const handle of listeners.splice(0)) void handle.remove();
};

/**
 * Start the live camera behind the page, in `window` (the page's points; the
 * page must be see-through there). Answers once it runs, or with why not.
 * `onText`: everything in view, at most ten times a second. `onEnded`: it
 * stopped by itself; not after `stopCapture`. `reader`: which reader it is, where the app says.
 */
export async function startCapture({
  window,
  fast = false,
  onText,
  onEnded,
}: {
  window: ScanBox;
  /** The quicker, rougher reading. */
  fast?: boolean;
  onText: (text: ScanText) => void;
  onEnded: (why: CaptureFailure) => void;
}): Promise<{ ok: true; reader?: CaptureReader } | { failed: CaptureFailure }> {
  if (!isNativeApp()) return { failed: "unsupported" };
  const mine = ++turn;
  const live = () => mine === turn;
  try {
    const { TextCapture } = await loadCapture();
    const added = await Promise.all([
      TextCapture.addListener("text", (seen) => live() && onText(seen)),
      TextCapture.addListener("ended", ({ why }) => {
        if (!live()) return;
        turn++;
        dropListeners();
        onEnded(failureOf(why));
      }),
    ]);
    if (!live()) {
      for (const handle of added) void handle.remove();
      return { failed: "stopped" };
    }
    dropListeners();
    listeners = added;
    const answer = await TextCapture.start({ window, fast, languages: asked() });
    if (!live()) return { failed: "stopped" };
    if ("ok" in answer) return { ok: true, ...(answer.reader && { reader: answer.reader }) };
    turn++;
    dropListeners();
    return { failed: failureOf(answer.failed) };
  } catch {
    if (live()) dropListeners();
    return { failed: live() ? "failed" : "stopped" };
  }
}

/** This app's page in the phone's settings, where a refused camera is turned on. */
export async function openPhoneSettings(): Promise<void> {
  if (isNativeApp()) await (await loadCapture()).TextCapture.openSettings();
}

/**
 * Tells a test build's camera log what the scan made of a facts panel, in counts: why no step was asked for shows only
 * there. Other builds keep nothing, and a phone with no such call says nothing.
 */
export async function noteFacts(counts: Record<string, number>): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await (await loadCapture()).TextCapture.noteFacts(counts);
  } catch (error) {
    // Android, or an app from before it could: a log that isn't there misses nothing.
    if ((error as { code?: unknown } | null)?.code === "UNIMPLEMENTED") return;
    console.warn("The camera's log took no note", errorKind(error));
  }
}

/** One short buzz in the hand, or a lighter tap (`light`). Nothing on a phone, or in an app, that has none. */
export async function buzz(kind?: "light"): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await (await loadCapture()).TextCapture.buzz(kind && { kind });
  } catch (error) {
    // An app from before it could, say. The screen says the same as the buzz.
    console.warn("The phone didn't buzz", errorKind(error));
  }
}

/**
 * Hold the scan, hearing nothing more of what is seen, or go on: what is in view then is said at once. The
 * iPhone's picture moves on meanwhile, so the page dims it, and its light goes out: `light` brings it back as the
 * same scan goes on, if it was on, and what is in view is said once it is back,
 * just before this answers. An app from before it could does
 * neither: the page stops listening all the same.
 */
export async function holdCapture(held: boolean, light = false): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { TextCapture } = await loadCapture();
    await (held ? TextCapture.hold() : TextCapture.resume({ light }));
  } catch (error) {
    console.warn("The camera's picture wasn't held", errorKind(error));
  }
}

/**
 * How long a still may take. The phone's own stages end sooner, all of them together (TextCapture.swift, about 14
 * seconds at the very worst), so this is the last guard: said earlier, the next tap would be refused.
 */
export const STILL_LIMIT_MS = 15_000;

const jpegOf = (data: string) =>
  new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type: "image/jpeg" });

/** A still: the photo and how many pixels it holds. `most`: taken as fine as its
 * camera takes one (and cut to what the view showed), so the phone's own camera would give nothing sharper.
 * `near`: it was taken from closer than the lens can see sharply. `told`: all the phone says of how it took it. */
export type Still = { picture: Blob; pixels: number; most?: boolean; near?: boolean; told?: object };

/**
 * One still from the running camera, as a JPEG, with how many pixels it holds (a page's small print needs a whole
 * photo's worth): what the page draws over the live view aims it. In memory only. Nothing on a phone, or in an
 * app, that can't take one (an iPhone before iOS 17, an older app): the phone's own camera is the way.
 * An iPhone takes it with a camera session of our own, never the scanner's still, which can hang over anything and
 * take the camera with it (B-4491): about two seconds, in which the page says to hold still.
 * It always answers. `null`: no still on this phone at all. `"again"`: this one failed or never came (one that
 * comes later is dropped), and the next may come: the live view stays and says so (B-4037).
 * `words`: it is of print, and the phone takes it once more by itself when it can make out no words in it.
 * `itself`: one nobody tapped for, which only the phone's log tells apart.
 */
export async function takeStill({ words = false, itself = false } = {}): Promise<Still | "again" | null> {
  if (!isNativeApp()) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const taken = await Promise.race([
      loadCapture().then(({ TextCapture }) => TextCapture.photo({ words, itself })),
      new Promise<Failed>((late) => (timer = setTimeout(() => late({ failed: "timeout" }), STILL_LIMIT_MS))),
    ]);
    if ("failed" in taken) {
      // A capture the camera refused, or never answered, is told apart from "no still here" (`none`), by its kind.
      if (taken.failed === "none") return null;
      console.warn(
        "The camera gave no still",
        taken.failed === "timeout" ? "timeout" : failureOf(taken.failed),
      );
      return "again";
    }
    if (!taken.data) return "again";
    const { data, ...told } = taken;
    return {
      picture: jpegOf(data),
      told,
      pixels: taken.width * taken.height,
      ...(taken.most && { most: true }),
      ...(taken.near && { near: true }),
    };
  } catch (error) {
    // A phone that has no such call (an older app) answers by throwing: no still here, as `none`.
    console.warn("The camera gave no still", errorKind(error));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Keep the camera where the page shows it, as the screen turns or resizes. */
export async function placeCapture(window: ScanBox): Promise<void> {
  if (isNativeApp()) await (await loadCapture()).TextCapture.place({ window });
}

/** Stop the camera; what it saw is dropped. Safe at any time, a start still on its way included. */
export async function stopCapture(): Promise<void> {
  turn++;
  dropListeners();
  if (isNativeApp()) await (await loadCapture()).TextCapture.stop();
}

const base64Of = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).replace(/^[^,]*,/, ""));
    reader.onerror = () => reject(new Error("unreadable"));
    reader.readAsDataURL(blob);
  });

type ReadStill = { text: StillText } | { failed: true };

/** A picture's lines as the phone's reader gives them, not yet turned level; null when it can't be read. */
export async function readPictureLines(data: string, fast = false): Promise<Seen | null> {
  if (!isNativeApp()) return null;
  try {
    const { TextCapture } = await loadCapture();
    const read = await TextCapture.readPicture({ data, fast, languages: asked() });
    return "failed" in read ? null : read;
  } catch {
    return null;
  }
}

/**
 * A photo's text, read on the phone; nothing is kept. `again`: given the first reading's lines, it may answer
 * with the page's lines read another way (its small print in bands, `pageStrips.ts`), which then stand.
 */
export async function readPicture(
  file: Blob,
  fast = false,
  again?: (first: readonly ScanLine[]) => Promise<ScanLine[] | null>,
): Promise<ReadStill> {
  const read = await readPictureLines(await base64Of(file).catch(() => ""), fast);
  if (!read) return { failed: true };
  const lines =
    (await again?.(read.lines).catch((error: unknown) => {
      console.warn("A photo's second reading failed", errorKind(error));
      return null;
    })) ?? read.lines;
  return { text: { ...read, lines: level(lines), pages: 1, pagesRead: 1 } };
}

/**
 * A PDF's text, its first pages only, read on the phone; nothing is kept. `pictures`: the pages (their indexes)
 * known to be pictures, which are drawn and read whatever line is typed over them. `range`: other pages than the
 * first, from which `pictures` and the lines then count.
 */
export async function readPdf(
  file: Blob,
  fast = false,
  pictures: readonly number[] = [],
  range?: PdfRange,
): Promise<ReadStill> {
  if (!isNativeApp()) return { failed: true };
  let pages: Handle | undefined;
  let stop: (() => void) | undefined;
  try {
    const { TextCapture } = await loadCapture();
    if (range?.onPage) pages = await TextCapture.addListener("page", ({ page }) => range.onPage?.(page));
    const reading = TextCapture.readPdf({
      data: await base64Of(file),
      fast,
      languages: asked(),
      pictures: [...pictures],
      ...(range && { from: range.from, to: range.to }),
    });
    stop = () =>
      void TextCapture.stopPdf().catch((error: unknown) =>
        console.warn("A PDF's reading couldn't be stopped", errorKind(error)),
      );
    if (range?.enough?.aborted) stop();
    else range?.enough?.addEventListener("abort", stop, { once: true });
    const read = await reading;
    return "failed" in read ? { failed: true } : { text: { ...read, lines: level(read.lines) } };
  } catch {
    return { failed: true };
  } finally {
    if (stop) range?.enough?.removeEventListener("abort", stop);
    void pages?.remove().catch(() => undefined);
  }
}

/** How long the phone's model may take. */
export const SORT_LIMIT_MS = 4000;

/** The phone's own model's answer for each field, or why there is none. Nothing leaves the phone. */
export async function sortText(fields: readonly SortField[], text: string): Promise<Sorted> {
  if (!isNativeApp()) return { failed: "unavailable" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Sorted>((resolve) => {
    timer = setTimeout(() => resolve({ failed: "timeout" }), SORT_LIMIT_MS);
  });
  const asked = loadCapture().then(({ TextCapture }) => TextCapture.sortText({ fields: [...fields], text }));
  try {
    return await Promise.race([asked, late]);
  } catch {
    return { failed: "failed" };
  } finally {
    clearTimeout(timer);
  }
}
