import type { ScanKind } from "./useScan";

/** A button of a scanner's one row. Its words and its look are `ScanFoot`'s; what it does is the scanner's. */
export type ScanWay =
  | "cancel"
  | "done"
  /** "Skip photo" and "Skip": Done's work, where the scan waits for a panel's photo, or for its front. */
  | "skipPhoto"
  | "skip"
  /** "Done, scan another". */
  | "another"
  | "photo"
  /** "Choose Photo", where no camera of ours is there to take one (a browser). */
  | "pick"
  /** "Choose File". */
  | "file"
  /** "Choose PDF". */
  | "pdf"
  /** "Choose File", on the paste sheet of a phone that reads photos. */
  | "choose"
  /** "Read it": words typed or mended by hand. */
  | "read"
  /** "Start scanning", on the first-run notice. */
  | "start";

/**
 * What the row holds on to: a label whose fields filled, or a photo just taken and kept. It stands until the
 * person taps on, or the camera surely sees something else, so the buttons never change back and forth.
 */
export type ScanHold = "label" | "photo" | null;

/** A scan at one moment, as any scanner can say it: all `scanRow` needs. What it leaves out is no. */
export type ScanMoment = {
  /** Something of a label is read and shows: Done has a record to hand over. */
  filled?: boolean;
  /** What the camera takes the thing in view for. */
  seen?: ScanKind | null;
  /** The live camera runs. */
  running?: boolean;
  /** The camera stopped, and the screen says so. */
  stopped?: boolean;
  /** A photo or a file is being taken or read, or a record handed over. */
  working?: boolean;
  /** Something scanned waits already: there is something to be done with. */
  kept?: boolean;
  /** The place takes one scan after another. */
  another?: boolean;
  /** What is scanned here mostly comes as a PDF. */
  pdfFirst?: boolean;
  /** No file is read here (the devices' camera). */
  photosOnly?: boolean;
  /** What the scan waits for of the panel it has in hand: its photo, its front, or another photo (one gave nothing). */
  asks?: "photo" | "front" | "another" | null;
  /** The phone keeps every camera from the app: no photo can be taken. */
  noPhoto?: boolean;
};

export type ScanRowSet = {
  /** To hand back at the next moment. */
  hold: ScanHold;
  /** Something is in hand: Done is the primary. */
  inHand: boolean;
  /** Left to right. The last is the row's one primary, unless Cancel stands alone. */
  ways: readonly ScanWay[];
  working: boolean;
};

const holdOf = (now: ScanMoment, was: ScanHold): ScanHold => {
  if (now.filled) return "label";
  // The page just photographed is still in view, and would be "seen" again at once; and the phone's own camera
  // may have taken it, this one stopped: only a tap ends this one.
  if (!was || was === "photo") return was;
  if (now.stopped) return null;
  if (now.working) return was;
  return now.running && now.seen !== "page" && now.seen !== "device" ? was : null;
};

const ASKED = {
  photo: ["cancel", "skipPhoto", "photo"],
  front: ["cancel", "skip"],
  another: ["cancel", "done", "photo"],
} as const satisfies Record<string, readonly ScanWay[]>;

/**
 * The one place that decides a scanner's buttons (B-4373, settled with the user 2026-12-27): one row, one primary,
 * the primary last at the bottom right, and no button that can't be used now. `was`: the hold it gave last.
 *
 * - Nothing known, or a list or a device seen: Cancel, Choose File, **Take Photo**.
 * - The same with something kept already: Done stands where Cancel did.
 * - A label filling, or a photo just kept: Cancel, Done scan another, **Done**. One scan only: Cancel, **Done**.
 * - A panel the scan asks a photo of: Cancel, Skip photo, **Take Photo**; with no camera any more Done is in Skip's
 *   place. One it asks the front of: Cancel, Skip.
 * - While a photo is read the row stays as it was (`working`).
 */
export const scanRow = (now: ScanMoment, was: ScanHold = null): ScanRowSet => {
  const hold = holdOf(now, was);
  // A photo taken away again (its x) leaves nothing in hand; where one scan is all, a photo never waits here.
  const inHand = hold === "label" || (hold === "photo" && !!now.kept && !!now.another);
  const first = now.kept ? "done" : "cancel";
  const ways: readonly ScanWay[] = inHand
    ? now.asks
      ? ASKED[now.asks]
      : now.another
        ? ["cancel", "another", "done"]
        : ["cancel", "done"]
    : now.pdfFirst
      ? [first, "photo", "pdf"]
      : now.noPhoto
        ? now.photosOnly
          ? [first]
          : [first, "file"]
        : now.photosOnly
          ? [first, "photo"]
          : [first, "file", "photo"];
  return { hold, inHand, ways, working: !!now.working };
};

/**
 * The paste sheet's row, by the same rule. `typed`: the box holds words; `read`: a label's fields show, read from
 * them; `pdfOnly`: what a file may be.
 */
export const pasteRow = ({
  typed,
  read,
  pdfOnly,
}: {
  typed: boolean;
  read: boolean;
  pdfOnly: boolean;
}): readonly ScanWay[] =>
  read
    ? typed
      ? ["cancel", "read", "done"]
      : ["cancel", "done"]
    : ["cancel", typed ? "read" : pdfOnly ? "pdf" : "choose"];
