// The person's age group, asked of the phone (ios/App/App/AgeSignal.swift, android's AgeSignalPlugin.kt): Apple's or
// Google's own question, if they show one. The plugin gives bounds or a word; this says what they mean. The answer
// stays on the phone, and nothing here logs it: only that asking went wrong. Who asks, and when: components/age/openAgeGate.tsx.

import { errorKind } from "~/lib/scan/errorKind";
import { isNativeApp } from "./platform";

/** The youngest the Terms allow. */
const MINIMUM_AGE = 13;

/** `declined`: a no, or no age set, so asking again gains nothing. `noAnswer`: an error, or an age that can't be told. */
export type AgeAnswer = "oldEnough" | "under13" | "declined" | "noAnswer";

/** The youngest and oldest the person can be, each only where the phone gives one. */
export type AgeBounds = { lower?: number | null; upper?: number | null };

type AgeSignalPlugin = {
  canAsk(): Promise<{ can: boolean }>;
  ask(): Promise<AgeBounds | { declined: true } | { failed: true; why?: string }>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ AgeSignal: AgeSignalPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    AgeSignal: registerPlugin<AgeSignalPlugin>("AgeSignal"),
  })));

/** Which side of 13 the phone's bounds are. An `upper` of 13 is the group below 13, told by its limit. */
export const groupOf = ({ lower, upper }: AgeBounds): AgeAnswer => {
  const from = lower ?? null;
  const to = upper ?? null;
  if (from === null && to === null) return "declined";
  if (from !== null && from >= MINIMUM_AGE) return "oldEnough";
  return to !== null && to <= MINIMUM_AGE ? "under13" : "noAnswer";
};

/** Whether this phone has a question to ask: not on the web, before iOS 26, or in an app without the plugin. */
export async function canAskAge(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    return (await (await load()).AgeSignal.canAsk()).can === true;
  } catch (error) {
    // Everyone is let in unasked then: it must leave a trace.
    console.warn("The phone's age question isn't there", errorKind(error));
    return false;
  }
}

/** Asks. It may take minutes, while the person reads the phone's question; it never throws. */
export async function askAge(): Promise<AgeAnswer> {
  if (!isNativeApp()) return "noAnswer";
  try {
    const said = await (await load()).AgeSignal.ask();
    if ("failed" in said) {
      // What broke, and nothing about the person. None: Google hasn't verified them yet, which stays unsaid.
      if (said.why !== undefined) console.warn("The phone's age question failed", said.why);
      return "noAnswer";
    }
    return "declined" in said ? "declined" : groupOf(said);
  } catch (error) {
    console.warn("The phone's age question failed", errorKind(error));
    return "noAnswer";
  }
}
