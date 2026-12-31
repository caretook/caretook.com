// The phone's part of reading a filled sheet (ios/App/App/SheetScan.swift, in the label check's build alone): its
// camera screen, its text reader, and the folder a scan is kept in. A failure is its kind, never what was read.

import type { DigitPicture, DigitWords, Grey, SheetCode } from "./sheetReader";
import type { SheetNote } from "./sheetNote";

import { toBase64 } from "@caretook/data/domain";
import { nativePlatform } from "~/lib/native/platform";
import { errorKind } from "~/lib/scan/errorKind";
import { PHONE_SHEETS_FOLDER, SHEETS_PULLED_FILE } from "./sheetNames";

export type PhonePhoto = { grey: Grey; codes: SheetCode[]; phone: { model: string; system: string } };

type Failed = { failed: string };
type SheetScanPlugin = {
  take(): Promise<
    | {
        ok: true;
        width: number;
        height: number;
        grey: string;
        codes: SheetCode[];
        model: string;
        system: string;
      }
    | Failed
  >;
  digits(options: {
    pictures: { width: number; height: number; data: string }[];
  }): Promise<{ words: DigitWords[] } | Failed>;
  keep(options: { id: string; folder: string; note: SheetNote }): Promise<{ ok: true } | Failed>;
  drop(): Promise<void>;
  kept(options: { folder: string; list: string }): Promise<{ count: number } | Failed>;
};

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ SheetScan: SheetScanPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    SheetScan: registerPlugin<SheetScanPlugin>("SheetScan"),
  })));

/** Whether this phone can read a filled sheet: an iPhone alone. */
export const readsSheets = () => nativePlatform() === "ios";

function bytesOf(base64: string): Uint8Array {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** The phone's own camera screen, for one photo, which stays with the phone until it is kept, dropped or replaced. */
export async function takeSheetPhoto(): Promise<PhonePhoto | Failed> {
  try {
    const taken = await (await load()).SheetScan.take();
    if ("failed" in taken) return taken;
    const { width, height, codes, model, system } = taken;
    return { grey: { width, height, data: bytesOf(taken.grey) }, codes, phone: { model, system } };
  } catch {
    return { failed: "unsupported" };
  }
}

/** What the phone's text reader finds in each picture. Throws when it fails: no answer is not "nothing there". */
export async function readDigitPictures(pictures: readonly DigitPicture[]): Promise<readonly DigitWords[]> {
  const { SheetScan } = await load();
  const read = await SheetScan.digits({
    pictures: pictures.map(({ width, height, data }) => ({ width, height, data: toBase64(data) })),
  });
  if ("failed" in read) throw new Error(read.failed);
  return read.words;
}

/** Keeps the photo with its note, for the Mac to fetch. Answers why it wasn't, or null. */
export async function keepSheet(note: SheetNote): Promise<string | null> {
  try {
    const kept = await (await load()).SheetScan.keep({ id: note.id, folder: PHONE_SHEETS_FOLDER, note });
    return "failed" in kept ? kept.failed : null;
  } catch {
    return "unsupported";
  }
}

/** The photo is forgotten. */
export async function dropSheetPhoto(): Promise<void> {
  try {
    await (await load()).SheetScan.drop();
  } catch (error) {
    // No plugin: nothing was held. Anything else may have left the photo in memory.
    if ((error as { code?: unknown } | null)?.code !== "UNIMPLEMENTED")
      console.warn("Sheet scan: the photo wasn't forgotten", errorKind(error));
  }
}

/** How many scans are on the phone, once those the Mac has are cleared. Throws when the phone can't say. */
export async function countSheets(): Promise<number> {
  const { SheetScan } = await load();
  const kept = await SheetScan.kept({ folder: PHONE_SHEETS_FOLDER, list: SHEETS_PULLED_FILE });
  if ("failed" in kept) throw new Error(kept.failed);
  return kept.count;
}
