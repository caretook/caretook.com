/**
 * A todo tree's guide lines (`TodoTree`, `TodoRow`): from under a row's tick a
 * line runs down through its steps and curves in to each step's tick, in
 * every look. Pseudo-elements only, so the rows' layout is untouched.
 *
 * Where a level's line runs is its parent's tick's centre, and so its indent
 * (`GuideIndent`): `list` (a list row's 24px tick: the line 12px in, the
 * steps' ticks 24px past it), `easyTick` (easy mode's 32px tick or its space:
 * 16px in, then 32px), `easyPlain` (easy mode with no ticks: 12px in, then
 * 12px to the title). A step's `<li>` carries the line on past it to the next
 * step (`after`, not after the last); its row the curve in to its tick
 * (`before`, 4px short of it, down to the tick's centre: 22px on a list row,
 * the middle of an easy row, whose tick is centred); a row with steps the
 * line down from under its tick to its end (`after`).
 */
export type GuideIndent = "list" | "easyTick" | "easyPlain";

/** The list of a row's steps: its indent. */
export const GUIDE_INDENT: Record<GuideIndent, string> = {
  list: "ms-3 ps-6",
  easyTick: "ms-4 ps-8",
  easyPlain: "ms-3 ps-3",
};

/** The indent under a row: easy mode's with or without ticks, else a list row's (a context row's too). */
export const guideIndent = (look: string, ticks: boolean): GuideIndent =>
  look === "easy" ? (ticks ? "easyTick" : "easyPlain") : "list";

/**
 * A greyed tick: a box that can't be ticked here, at full strength (a disabled
 * box fades to 20%) in the guide line's colour. A context row's (it only places
 * its branch) and Add step's new step (B-2385).
 */
export const GREYED_TICK = "checkbox border-base-300 shrink-0 disabled:opacity-100";

const LINE = "after:border-base-300 after:pointer-events-none after:absolute after:border-s";

/** A step's `<li>`: the line on down past it to the next step. */
export const STEP_LINE: Record<GuideIndent, string> = {
  list: `relative ${LINE} after:top-0 after:bottom-0 last:after:hidden after:-start-6`,
  easyTick: `relative ${LINE} after:top-0 after:bottom-0 last:after:hidden after:-start-8`,
  easyPlain: `relative ${LINE} after:top-0 after:bottom-0 last:after:hidden after:-start-3`,
};

const ELBOW =
  "relative before:border-base-300 before:pointer-events-none before:absolute before:top-0 before:rounded-es-lg before:border-s before:border-b";

/** A step's row: the curve in to its tick, from its parent's line (`indent`), down to the tick's centre. */
export const stepElbow = (indent: GuideIndent, easy: boolean) => {
  const across = {
    list: "before:-start-6 before:w-5",
    easyTick: "before:-start-8 before:w-7",
    easyPlain: "before:-start-3 before:w-2",
  }[indent];
  return `${ELBOW} ${across} ${easy ? "before:h-1/2" : "before:h-[22px]"}`;
};

/** A row with steps: the line down from under its tick (none with no ticks in easy mode). */
export const stepsBelow = (indent: GuideIndent) =>
  ({
    list: `relative ${LINE} after:start-3 after:top-[34px] after:bottom-0`,
    easyTick: `relative ${LINE} after:start-4 after:top-[calc(50%+16px)] after:bottom-0`,
    easyPlain: "",
  })[indent];
