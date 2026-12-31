import { expect } from "vitest";
import { whileTurning } from "./scanClock";
import { capture } from "./standInCapture";

/** The scan's fields with a value: ticked, still being read, or with a "?". */
export const fieldsRead = () =>
  document.querySelectorAll('[data-scan-field]:not([data-scan-field="waiting"])').length;

/** What the scan's band says now, by its key ("missing", "enough"), or "" for none. */
export const scanCue = () => document.querySelector("[data-scan-cue]")?.getAttribute("data-scan-cue") ?? "";

/**
 * Turns a label before the camera until the scan's one turn is over, with `fields` of it read. The directions
 * are never among them: the form has them.
 */
export const turnLabel = async (fields: number, label: Parameters<typeof capture.turn>[0]) => {
  let at = 0;
  const turn = () => capture.turn(label, at++);
  await whileTurning(turn, () =>
    // Turned here too: a file without `scanClock` has only this.
    expect.poll(() => (turn(), ["enough", "ready"].includes(scanCue()))).toBe(true),
  );
  expect(fieldsRead()).toBe(fields);
};
