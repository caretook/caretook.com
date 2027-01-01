// The note kept beside a photo of a filled sheet: everything measured and read in it, box by box, and what the
// person said was right, so that a later reader can be scored on the same photo (scripts/scan-check/readSheets.mjs).
// It holds real health details: it stays on the phone and the Mac.
//
// Types alone are imported, so Node can run it.

import type { SheetCorner, SheetSideName } from "../../../../lib/booklet/sheetMap";
import type { BoxReading, Fit, PlaceFailure, SheetCode, SheetReading } from "./sheetReader";

export const SHEET_NOTE_KIND = "caretook-sheet-scan";
export const SHEET_NOTE_VERSION = 1;

export const PENS = ["ballpoint", "gel", "felt", "pencil"] as const;
export type Pen = (typeof PENS)[number];
export const SURFACES = ["table", "clipboard", "hand"] as const;
export type Surface = (typeof SURFACES)[number];

/**
 * How a box's right value is known. `answered`: the app wasn't sure, and the person said; `changed`: it was sure,
 * and the person said otherwise; `seen`: it was sure, and the person saved without changing it, which is weaker,
 * since nobody checks every box.
 */
export type Said = "answered" | "changed" | "seen";
/** `value`: `filled` or `empty` for a square; a digit or `empty` for a digit's box. */
export type NoteBox = BoxReading & { said?: Said; value?: string };

/**
 * Why a photo has no reading: no sheet was found in it, the phone's text reader failed (`reader`), or our own code
 * did (`fault`). Notes kept before `fault` was told apart say `reader` for both.
 */
export type ScanFailure = PlaceFailure | "reader" | "fault";
/** `error`: of a `reader` or a `fault`, what failed. */
export type ScanFailed = { failed: ScanFailure; error?: string };

export type SheetNote = {
  kind: typeof SHEET_NOTE_KIND;
  version: number;
  id: string;
  at: string;
  /** The same for the two sides of one paper. */
  pair: string;
  /** The label check's build, the reader's version and the map's. */
  build: string;
  reader: number;
  map: number;
  phone: { model: string; system: string };
  /** Null: not said. */
  pen: Pen | null;
  surface: Surface | null;
  codes: readonly SheetCode[];
  boxes: NoteBox[];
  /** The photo as kept, by the phone: how the Mac knows that it has it whole. */
  photo?: { width: number; height: number; bytes: number; sha256: string };
} & (ScanFailed | { failed?: never; side: SheetSideName; fit: Fit; marks: SheetCorner[]; wayUp: number });

type NoteFacts = Pick<SheetNote, "id" | "at" | "pair" | "build" | "phone" | "pen" | "surface" | "codes"> & {
  versions: { reader: number; map: number };
};

/** What is kept of a scan. `said`: the values the person gave, by box id. */
export function makeNote(
  { versions, ...facts }: NoteFacts,
  read: ScanFailed | (SheetReading & { side: SheetSideName }),
  said: Readonly<Record<string, string>> = {},
): SheetNote {
  const common = { kind: SHEET_NOTE_KIND, version: SHEET_NOTE_VERSION, ...facts, ...versions } as const;
  if ("failed" in read) return { ...common, ...read, boxes: [] };
  const { side, fit, marks, wayUp, boxes } = read;
  return {
    ...common,
    side,
    fit,
    marks,
    wayUp,
    boxes: boxes.map((box): NoteBox => {
      const value = said[box.id];
      if (value !== undefined) return { ...box, said: box.sure ? "changed" : "answered", value };
      // One still unsure that nobody answered: its right value isn't known.
      return box.sure && box.read !== null ? { ...box, said: "seen", value: box.read } : box;
    }),
  };
}

/** A box's right value and how it is known; null when it isn't. */
export const truthOf = ({ said, value }: NoteBox): { value: string; how: Said } | null =>
  said && value !== undefined ? { value, how: said } : null;

/** A note's file read back: the note, or why it is none. */
export function parseNote(text: string): { note: SheetNote } | { error: string } {
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    return { error: "not whole" };
  }
  const note = (typeof read === "object" && read !== null ? read : {}) as Partial<
    SheetNote & { fit: unknown; side: unknown }
  >;
  if (note.kind !== SHEET_NOTE_KIND) return { error: "not a filled sheet's note" };
  if (note.version !== SHEET_NOTE_VERSION) return { error: `of another version (${String(note.version)})` };
  const whole =
    typeof note.id === "string" &&
    typeof note.pair === "string" &&
    Array.isArray(note.codes) &&
    Array.isArray(note.boxes) &&
    typeof note.photo?.sha256 === "string" &&
    (typeof note.failed === "string" || (Array.isArray(note.fit) && typeof note.side === "string"));
  return whole ? { note: note as SheetNote } : { error: "not whole" };
}
