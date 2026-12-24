import type { ScannedMedication } from "@caretook/data/domain";

// A scanned label on its way from where it was scanned (Jot) to the Add medication form, on another page. In
// memory only, never in history state or storage: one at a time, dropped once the form has it, when another
// takes its place, and when the app is left.

let held: ScannedMedication | null = null;
let watching = false;

/** Drop what is held. */
export const dropScan = () => {
  held = null;
};

/** Hold a label's reading for the form about to open. */
export function handScan(scanned: ScannedMedication) {
  held = scanned;
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") dropScan();
  });
}

/** The reading held, if any: its form starts from it, and drops it once it is up (`dropScan`). */
export const heldScan = () => held;
