// SCAN_STEP_LOG: THE TRY ONLY. This file lives on the try branch and is never merged (B-4037): it is gone
// when that item is closed. It tells where a device's photo stops on a real phone: the name of each step and
// when, and nothing else: never a photo, a number, a word read or an answer. Nothing sends it: one small file
// on the phone (Library/scan-steps.log), fetched by hand.

import { isNativeApp } from "~/lib/native/platform";

const FILE = "scan-steps.log";
/** The steps there are: a step is one of these names, so nothing read can ever be written by mistake. */
export type ScanStep =
  | "scanner-opened"
  | "live-sees-device"
  | "shutter"
  | "still-asked"
  | "still-came"
  | "still-none"
  | "still-late"
  | "own-camera-opened"
  | "file-picked"
  | "words-read-started"
  | "words-read-ended"
  | "taken-as-device"
  | "taken-as-words"
  | "taken-as-label"
  | "taken-as-page"
  | "taken-as-nothing"
  | "cut-started"
  | "cut-ended"
  | "queued"
  | "upright-started"
  | "upright-ended"
  | "upright-failed"
  | "hold-started"
  | "hold-ended"
  | "hold-failed"
  | "model-kind-started"
  | "model-kind-ended"
  | "model-list-started"
  | "model-list-ended"
  | "read-ended"
  | "read-failed"
  | "camera-held"
  | "camera-let-go"
  | "camera-ended"
  | "scanner-closed";

let writing: Promise<unknown> = Promise.resolve();
let sitting = 0;

/** Writes one step with its time. It never throws and nobody waits for it. */
export function scanStep(step: ScanStep): void {
  if (!isNativeApp()) return;
  if (step === "scanner-opened") sitting += 1;
  const line = `${new Date().toISOString()} ${Math.round(performance.now())} s${sitting} ${step}\n`;
  writing = writing
    .then(async () => {
      const { Directory, Encoding, Filesystem } = await import("@capacitor/filesystem");
      await Filesystem.appendFile({
        path: FILE,
        data: line,
        directory: Directory.Library,
        encoding: Encoding.UTF8,
      });
    })
    .catch(() => undefined);
}
