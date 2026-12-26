// SCAN_STEP_LOG: THE TRY ONLY. This file lives on the try branch and is never merged (B-4037): it is gone
// when that item is closed. It tells where a device's photo stops on a real phone: the name of each step and
// when, and nothing else: never a photo, a number, a word read or an answer. Nothing sends it: one small file
// on the phone (Library/scan-steps.log), fetched by hand.

import type { LensSaid, StillSaid } from "~/lib/native/textCapture";

import { isNativeApp } from "~/lib/native/platform";
import { onStillSaid } from "~/lib/native/textCapture";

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
  | "still-failed"
  | "still-scanner-answered-or-over"
  | "still-session-started"
  | "still-settled"
  | "still-taken"
  | "still-scanner-back"
  | "still-by-scanner"
  | "still-by-own"
  | "still-lens-wide"
  | "still-lens-ultrawide"
  | "still-lens-tele"
  | "still-lens-other"
  | "still-focusing"
  | "still-focused"
  | "still-zoom-hundredths"
  | "still-focus-place-hundredths"
  | "still-width"
  | "still-height"
  | "tap-lens-wide"
  | "tap-lens-ultrawide"
  | "tap-lens-tele"
  | "tap-lens-other"
  | "tap-focusing"
  | "tap-focused"
  | "tap-zoom-hundredths"
  | "tap-focus-place-hundredths"
  | "shutter-while-reading"
  | "shutter-while-idle"
  | "read-kind-cuff"
  | "read-kind-oximeter"
  | "read-kind-thermometer"
  | "read-kind-scale"
  | "read-kind-none"
  | "read-numbers"
  | "read-doubts"
  | "own-camera-asked"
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
/** The device photos being read now (a read's first step to its last). */
let reading = 0;

const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.round(n) : undefined);
const LENSES = { wide: "wide", ultraWide: "ultrawide", tele: "tele", other: "other" } as const;

/** What a lens was doing: which, focusing or not, its zoom and its focus place. */
function lensSteps(when: "tap" | "still", said: LensSaid | undefined): void {
  if (!said) return;
  const lens = LENSES[said.lens as keyof typeof LENSES] as (typeof LENSES)[keyof typeof LENSES] | undefined;
  if (lens) scanStep(`${when}-lens-${lens}`);
  if (typeof said.focusing === "boolean") scanStep(said.focusing ? `${when}-focusing` : `${when}-focused`);
  if (count(said.zoom) !== undefined) scanStep(`${when}-zoom-hundredths`, count(said.zoom));
  if (count(said.focus) !== undefined) scanStep(`${when}-focus-place-hundredths`, count(said.focus));
}

/** How a device's read ended: its kind, how many numbers were named and how many of them carry a "?". Never a number. */
export function readSteps(kind: string | null, numbers: number, doubts: number): void {
  const known = ["cuff", "oximeter", "thermometer", "scale"] as const;
  const is = known.find((k) => k === kind);
  scanStep(is ? `read-kind-${is}` : "read-kind-none");
  scanStep("read-numbers", count(numbers));
  scanStep("read-doubts", count(doubts));
}

/** The phone's own stages of a still, each with the milliseconds it ended at, counted from the call. */
export function stillSteps(said: StillSaid): void {
  const { times, by } = said;
  lensSteps("tap", said.before);
  if (by === "scanner" || by === "own") scanStep(`still-by-${by}`);
  lensSteps("still", said.camera);
  if (count(said.width) !== undefined) scanStep("still-width", count(said.width));
  if (count(said.height) !== undefined) scanStep("still-height", count(said.height));
  const names = {
    scanner: "still-scanner-answered-or-over",
    started: "still-session-started",
    settled: "still-settled",
    taken: "still-taken",
    back: "still-scanner-back",
  } as const;
  for (const [key, step] of Object.entries(names)) {
    const ms = times?.[key];
    if (typeof ms === "number" && Number.isFinite(ms)) scanStep(step, Math.round(ms));
  }
}

/** Writes one step with its time (and, for a stage the phone timed, its milliseconds). It never throws and nobody waits for it. */
export function scanStep(step: ScanStep, ms?: number): void {
  if (!isNativeApp()) return;
  if (step === "scanner-opened") sitting += 1;
  if (step === "upright-started") reading += 1;
  if (step === "read-ended") reading = Math.max(0, reading - 1);
  if (step === "shutter")
    queueMicrotask(() => scanStep(reading > 0 ? "shutter-while-reading" : "shutter-while-idle"));
  const line = `${new Date().toISOString()} ${Math.round(performance.now())} s${sitting} ${step}${ms === undefined ? "" : ` +${ms}ms`}\n`;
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

// Every still asked for is told here, come or not: a failed one's stages are the ones worth reading.
onStillSaid(stillSteps);
