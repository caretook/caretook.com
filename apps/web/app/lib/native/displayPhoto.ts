// A photo of a health device's screen, read by the phone's own model (ios/App/App/DisplayPhoto.swift): hold one
// picture, ask it one of two fixed questions, let it go. Only an iPhone with Apple's model, in an app built with
// its kit, has it: the web, Android and every other iPhone answer that the model is not here. Screens call the
// reader over this (lib/scan/displayRead.ts), never the plugin.
//
// Nothing here logs: an answer holds a reading.

import { isNativeApp, nativePlatform } from "./platform";

/** The two questions the plugin knows: which kind of device, and the list of its numbers. */
export type DisplayAsk = "kind" | "list";

/**
 * Why the model is not here: `system` (an iOS before the model's), `phone` (this phone can't run it), `off`
 * (Apple Intelligence is switched off), `notReady` (the model is still being fetched), `build` (an app built
 * without the model's kit), `none` (the web, Android, an app from before this).
 */
export type DisplayModelMissing = "system" | "phone" | "off" | "notReady" | "build" | "none";
export type DisplayModel = { model: true } | { model: false; why: DisplayModelMissing };

type DisplayPhotoPlugin = {
  available(): Promise<{ model: boolean; why?: string }>;
  hold(options: { picture: string }): Promise<{ ok: true } | { failed: string }>;
  ask(options: { what: DisplayAsk }): Promise<{ text: string } | { failed: string }>;
  drop(): Promise<void>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplayPhoto: DisplayPhotoPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplayPhoto: registerPlugin<DisplayPhotoPlugin>("DisplayPhoto"),
  })));

const WHYS: readonly string[] = [
  "system",
  "phone",
  "off",
  "notReady",
  "build",
] satisfies DisplayModelMissing[];
const NOT_HERE: DisplayModel = { model: false, why: "none" };

/** Whether the phone's own model can read a picture here, and why not. */
export async function displayModel(): Promise<DisplayModel> {
  if (!isNativeApp() || nativePlatform() !== "ios") return NOT_HERE;
  try {
    const { model, why } = await (await load()).DisplayPhoto.available();
    if (model === true) return { model: true };
    return { model: false, why: why && WHYS.includes(why) ? (why as DisplayModelMissing) : "phone" };
  } catch {
    // An app from before the plugin was in it.
    return NOT_HERE;
  }
}

/** Is the phone's own model here? Not on the web, on Android, or in an app without the plugin. */
export const displayModelHere = async () => (await displayModel()).model;

/** Hands the plugin one upright JPEG (base64) to hold in memory, in place of any before. False when it couldn't. */
export async function holdPicture(base64: string): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const held = await (await load()).DisplayPhoto.hold({ picture: base64 });
    return "ok" in held;
  } catch {
    return false;
  }
}

/** One ask of the held picture: the model's answer as text, or `null` for any failure. */
export async function askPicture(what: DisplayAsk): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    const said = await (await load()).DisplayPhoto.ask({ what });
    return "text" in said && typeof said.text === "string" ? said.text : null;
  } catch {
    return null;
  }
}

/** Lets the held picture go. */
export async function dropPicture(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await (await load()).DisplayPhoto.drop();
  } catch {
    // Nothing was held, or the app has no plugin.
  }
}
