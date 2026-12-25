// Listening with the iPhone's own dictation (ios/App/App/Dictation.swift): a
// list of names in as hints, the words said out. The sound never leaves the
// phone's memory and is dropped once heard. It knows nothing of what is said
// for. Screens call this, never the plugin.
//
// Nothing here logs what was heard. A failure is its kind.

import { errorKind } from "../scan/barcode";
import { isNativeApp, nativePlatform } from "./platform";

/** Where a refused microphone is turned on: the app's page in the phone's settings, the scanner's way there. */
export { openPhoneSettings } from "./textCapture";

/** Why a take didn't start, or gave no words. */
export type ListenFailure =
  /** The microphone, or the phone's speech, was refused. */
  | "denied"
  /** The phone's speech files aren't there yet. */
  | "unready"
  | "failed"
  | "unsupported";

/** What a take gave: its words, and how loud the room was under the voice (dBFS; nearer 0 is louder). */
export type Heard = { text: string; floor: number };

/** A take that is listening. Each ends it; after either, nothing more is called. */
export type Take = {
  /** Ends the take and answers its words. */
  stop(): Promise<Heard | { failed: ListenFailure }>;
  /** Ends the take and drops what was said. */
  cancel(): Promise<void>;
};

type Handle = { remove(): Promise<void> };
type Ended = { take: string; text?: string; floor?: number; why?: string };
type DictationPlugin = {
  available(): Promise<{ able: boolean }>;
  start(options: { take: string; names: string[] }): Promise<void>;
  stop(options: { take: string }): Promise<{ text: string; floor: number }>;
  cancel(options: { take: string }): Promise<void>;
  addListener(event: "preview", fn: (said: { take: string; text: string }) => void): Promise<Handle>;
  addListener(event: "ended", fn: (end: Ended) => void): Promise<Handle>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ Dictation: DictationPlugin }> | undefined;
const loadDictation = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    Dictation: registerPlugin<DictationPlugin>("Dictation"),
  })));

const FAILURES: readonly string[] = ["denied", "unready", "unsupported"] satisfies ListenFailure[];
/** The kind the phone rejected with: its error's code, else its message. Anything else is `failed`. */
const failureOf = (error: unknown): ListenFailure => {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const kind = [code, message].find((said) => typeof said === "string" && FAILURES.includes(said));
  return (kind as ListenFailure | undefined) ?? "failed";
};
const heardOf = (answer: { text?: unknown; floor?: unknown }): Heard | { failed: ListenFailure } =>
  typeof answer.text === "string" && answer.text.trim()
    ? { text: answer.text.trim(), floor: typeof answer.floor === "number" ? answer.floor : -Infinity }
    : { failed: "failed" };

/** Can this phone listen? Only the iPhone app, where its plugin says so: not the web, Android or an older app. */
export async function canListen(): Promise<boolean> {
  if (nativePlatform() !== "ios") return false;
  try {
    return (await (await loadDictation()).Dictation.available()).able === true;
  } catch (error) {
    // An app from before the listener was in it says so; anything else is a fault worth a trace.
    if ((error as { code?: unknown } | null)?.code !== "UNIMPLEMENTED")
      console.warn("The microphone couldn't be asked about", errorKind(error));
    return false;
  }
}

/** Rises with each start and end, so a start still on its way knows it is over. */
let turn = 0;
/**
 * Every take has an id of its own, which the phone puts on each event and takes with each stop and cancel.
 * Both sides drop what isn't the present take's: an earlier take's late words never land in a later one's
 * box, and never end it on the page while its microphone is still open.
 */
const PAGE = crypto.randomUUID();
let listeners: Handle[] = [];
const dropListeners = () => {
  for (const handle of listeners.splice(0)) void handle.remove();
};

/**
 * Start a take, the phone told `names` as words it may hear. Answers once it listens, or with why not.
 * `onPreview`: the words so far, to show only; the take's own words come from `stop`. `onEnded`: the phone
 * ended the take by itself: at its time limit, with what was heard, or as the app was left, with nothing.
 */
export async function listen({
  names,
  onPreview,
  onEnded,
  signal,
}: {
  names: readonly string[];
  onPreview: (text: string) => void;
  onEnded: (heard: Heard | { failed: ListenFailure | "left" }) => void;
  /** Aborted while the take is still starting, the start is given up at once and the phone told. */
  signal?: AbortSignal;
}): Promise<Take | { failed: ListenFailure }> {
  if (!isNativeApp()) return { failed: "unsupported" };
  const mine = ++turn;
  const take = `${PAGE}:${mine}`;
  const live = () => mine === turn;
  const end = () => {
    turn++;
    dropListeners();
  };
  try {
    const { Dictation } = await loadDictation();
    const added = await Promise.all([
      Dictation.addListener("preview", (said) => live() && said.take === take && onPreview(said.text)),
      Dictation.addListener("ended", (ended) => {
        if (!live() || ended.take !== take) return;
        end();
        onEnded(ended.why === "left" ? { failed: "left" } : heardOf(ended));
      }),
    ]);
    if (!live()) {
      for (const handle of added) void handle.remove();
      return { failed: "failed" };
    }
    dropListeners();
    listeners = added;
    // A start can wait long (the permission, the phone's speech files): whoever asked may give it up meanwhile.
    const givenUp = new Promise<"givenUp">((resolve) => {
      if (signal?.aborted) resolve("givenUp");
      else signal?.addEventListener("abort", () => resolve("givenUp"), { once: true });
    });
    const starting = Dictation.start({ take, names: [...names] });
    if ((await Promise.race([starting, givenUp])) === "givenUp") {
      starting.catch(() => undefined);
      if (live()) end();
    }
    if (!live()) {
      // Nobody holds this take any more: its microphone closes.
      void Dictation.cancel({ take }).catch((error: unknown) =>
        console.warn("The microphone's take wasn't cancelled", errorKind(error)),
      );
      return { failed: "failed" };
    }
    return {
      async stop() {
        if (!live()) return { failed: "failed" };
        end();
        try {
          return heardOf(await Dictation.stop({ take }));
        } catch (error) {
          return { failed: failureOf(error) };
        }
      },
      async cancel() {
        if (!live()) return;
        end();
        try {
          await Dictation.cancel({ take });
        } catch (error) {
          // Nothing to tell the person: the take is over on the page. The microphone may still be open.
          console.warn("The microphone's take wasn't cancelled", errorKind(error));
        }
      },
    };
  } catch (error) {
    if (!live()) return { failed: "failed" };
    end();
    return { failed: failureOf(error) };
  }
}
