import type { ScannedMedication } from "@caretook/data/domain";

import { onForget } from "~/lib/auth/onForget";

// A scanned label on its way from where it was scanned (Jot) to the Add medication form, on another page. In
// memory only, never in history state or storage: one at a time, dropped once the form has it, when another
// takes its place, when the app is left, and at sign-out (`onForget`).

let held: ScannedMedication | null = null;
/** Jot's line it came from (`waitingScans`): the form ends it once it is saved, and Jot comes back. */
let from: number | null = null;
/** Where in the form it asked to open: at the ingredients, else at its start. */
let at: "ingredients" | null = null;
let watching = false;

/** Drop what is held. */
export const dropScan = () => {
  held = null;
  from = null;
  at = null;
};
onForget(dropScan);

/** Hold a label's reading for the form about to open; `line`: the line of Jot's it is; `part`: where the form opens. */
export function handScan(
  scanned: ScannedMedication,
  line: number | null = null,
  part: "ingredients" | null = null,
) {
  held = scanned;
  from = line;
  at = part;
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") dropScan();
  });
}

/** The reading held, if any: its form starts from it, and drops it once it is up (`dropScan`). */
export const heldScan = () => held;
/** The line of Jot's the reading held came from. */
export const heldLine = () => from;
/** Where the form opens with it, null for its start. */
export const heldPart = () => at;
