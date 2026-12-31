// What a hand feels, in the phone apps: one short buzz (the scanner's) for a
// finished record the person just made or changed, a lighter tap for a tick.
// Asked once the write is through, never for a refused save, a delete or an Undo.
// The app gives the buzz as it starts (`feltBy`, entry.client.tsx); on the website nothing does.

/** Two shared points asking within this are one save passing both. */
export const FELT_GAP_MS = 1000;

/** The point a save is asked at. Each names itself, so its next ask is known for a new save. */
type SavePoint = "guard" | "edit" | "row" | "jot" | "dose" | "draft" | "form";

let last: { from: SavePoint; at: number } | null = null;

type Buzz = (kind?: "light") => unknown;
let buzz: Buzz = () => undefined;

/** The phone's buzz, from here on. */
export const feltBy = (give: Buzz) => {
  buzz = give;
};

/**
 * A save went through: one buzz. A save can pass two shared points (the
 * form's guard, then its recorded edit); the second, from another point
 * within `FELT_GAP_MS`, or since this save `began` (its answer can wait on a
 * slow reload), is the same save and adds none. The same point again is a new
 * save (a second dose), however soon.
 */
export function feltSave(from: SavePoint, began = Infinity) {
  const at = Date.now();
  if (last && last.from !== from && (at - last.at < FELT_GAP_MS || last.at >= began)) return;
  last = { from, at };
  buzz();
}

/** A todo ticked or reopened: a lighter tap, every time. */
export function feltTick() {
  buzz("light");
}
