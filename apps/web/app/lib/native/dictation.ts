// Listening with the phone's own dictation (the iPhone's Dictation.swift,
// Android's DictationPlugin.kt): a list of names in as hints, the words said out. The sound never leaves the
// phone's memory and is dropped once heard. It knows nothing of what is said
// for. Screens call this, never the plugin.
//
// Nothing here logs what was heard. A failure is its kind.

import type { Language } from "@caretook/data/schema";

import { errorKind } from "../scan/errorKind";
import { isNativeApp } from "./platform";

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
  available(options: { language: Language }): Promise<{ able: boolean }>;
  /** `spare`, Android's: the region it listens in where the phone's own isn't there. */
  start(options: {
    take: string;
    names: string[];
    language: Language;
  }): Promise<{ spare?: string } | undefined>;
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
/** The kind the phone rejected with, its error's code. Anything else is `failed`. */
const failureOf = (error: unknown): ListenFailure => {
  const code = (error as { code?: unknown } | null)?.code;
  return FAILURES.includes(code as string) ? (code as ListenFailure) : "failed";
};
const heardOf = (answer: { text?: unknown; floor?: unknown }): Heard | { failed: ListenFailure } =>
  typeof answer.text === "string" && answer.text.trim()
    ? { text: answer.text.trim(), floor: typeof answer.floor === "number" ? answer.floor : -Infinity }
    : { failed: "failed" };

/** Can this phone listen in `language`? Only in the app, where its plugin says so: not the web or an older app. */
export async function canListen(language: Language): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    return (await (await loadDictation()).Dictation.available({ language })).able === true;
  } catch (error) {
    // An app from before the listener was in it says so; anything else is a fault worth a trace.
    if ((error as { code?: unknown } | null)?.code !== "UNIMPLEMENTED")
      console.warn("Dictation: unasked", errorKind(error));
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
 * Start a take in `language`, the phone told `names` as words it may hear. Answers once it listens, or with why not.
 * `onPreview`: the words so far, to show only; the take's own words come from `stop`. `onEnded`: the phone
 * ended the take by itself: at its time limit, or on an iPhone as a call came, with what was heard, or as the
 * app was left, with nothing.
 */
export async function listen({
  language,
  names,
  onPreview,
  onEnded,
  signal,
}: {
  language: Language;
  names: readonly string[];
  onPreview: (text: string) => void;
  onEnded: (heard: Heard | { failed: ListenFailure | "left" }) => void;
  /** Aborted while the take is still starting, the start is given up at once and the phone told. */
  signal?: AbortSignal;
}): Promise<Take | { failed: ListenFailure }> {
  if (!isNativeApp()) return { failed: "unsupported" };
  // Given up before it began: the phone is never asked, so no take is dropped and no permission prompt shown.
  if (signal?.aborted) return { failed: "failed" };
  const mine = ++turn;
  const take = `${PAGE}:${mine}`;
  const live = () => mine === turn;
  const end = () => {
    turn++;
    dropListeners();
  };
  try {
    const { Dictation } = await loadDictation();
    /** Tells the phone the take is over. Nothing to tell the person: on the page it already is. */
    const drop = () =>
      Dictation.cancel({ take }).catch((error: unknown) =>
        console.warn("The microphone's take wasn't cancelled", errorKind(error)),
      );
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
    const givenUp = new Promise<"given up">((resolve) => {
      if (signal?.aborted) resolve("given up");
      signal?.addEventListener("abort", () => resolve("given up"));
    });
    const starting = Dictation.start({ take, names: [...names], language });
    const started = await Promise.race([starting, givenUp]);
    if (started === "given up") {
      // `failed` is how the phone answers a start it was told to drop, so it is silent. It also says so when the
      // microphone itself won't open: that fault, in a start nobody waits for any more, leaves no trace either.
      starting.catch((error: unknown) => {
        if ((error as { code?: unknown } | null)?.code !== "failed")
          console.warn("A given-up take didn't start", errorKind(error));
      });
      if (live()) end();
    } else if (started?.spare) {
      console.warn("The phone's own region of the language isn't there: listening in", started.spare);
    }
    if (!live()) {
      // Nobody holds this take any more: its microphone closes.
      void drop();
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
        await drop();
      },
    };
  } catch (error) {
    if (!live()) return { failed: "failed" };
    end();
    return { failed: failureOf(error) };
  }
}
