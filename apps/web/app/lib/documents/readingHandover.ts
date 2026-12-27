import { onForget } from "../auth/onForget";

// A kept file read again on its own sheet, on its way to its entry's page, where what was read is checked. In
// memory only, never in history state or storage: one at a time, dropped once the page has it, when the app is
// left, and at sign-out (`onForget`).

let held: { entryId: string; documentId: string; file: File } | null = null;
let watching = false;

/** Drop what is held. */
export const dropReading = () => {
  held = null;
};
onForget(dropReading);

/** Hold the opened file for its entry's page about to open. */
export function handReading(entryId: string, documentId: string, file: File) {
  held = { entryId, documentId, file };
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") dropReading();
  });
}

/** The file held for this entry, if any: its page checks it, and drops it once it is up. */
export const heldReading = (entryId: string) => (held?.entryId === entryId ? held : null);
