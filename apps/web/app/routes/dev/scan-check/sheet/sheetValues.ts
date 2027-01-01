// What a reading and the person's taps together say of each box, while a scan is checked.

import type { SheetBlock, SheetBox, SheetSide } from "../../../../lib/booklet/sheetMap";
import type { BoxReading } from "./sheetReader";

import { fieldOf } from "./sheetReader";

/** The values the person gave, by box id. */
export type SaidValues = Readonly<Record<string, string>>;
export type CheckedBox = SheetBox & { reading: BoxReading; value: string | null; unsure: boolean };

/** Every box with its value as it stands: the person's, else the reading's. `unsure`: neither is sure of it. */
export const checkedBoxes = (side: SheetSide, readings: readonly BoxReading[], said: SaidValues) =>
  side.boxes.map((box, i): CheckedBox => {
    const reading = readings[i]!;
    const own = said[box.id];
    return { ...box, reading, value: own ?? reading.read, unsure: own === undefined && !reading.sure };
  });

/** A box given a value. Back to what the app was sure of, it is as if it had never been touched. */
export function withValue(said: SaidValues, { reading }: CheckedBox, value: string): SaidValues {
  const { [reading.id]: _before, ...rest } = said;
  return reading.sure && value === reading.read ? rest : { ...rest, [reading.id]: value };
}

/** The boxes of a digit's field, from the left. */
export const fieldBoxes = (boxes: readonly CheckedBox[], one: CheckedBox) =>
  boxes.filter((box) => box.kind === "digit" && fieldOf(box.id) === fieldOf(one.id));

/** A box something is in, or may be. */
export const isInked = ({ value, unsure }: CheckedBox) => unsure || value !== "empty";

/** A digit's value as it is shown: nothing for an empty box, "?" for ink nobody has read. */
export const digitShown = (value: string | null) => (value === null ? "?" : value === "empty" ? "" : value);

/**
 * What a check-in's empty date means, where the rest of it isn't empty: the same day as the row above. The first row
 * of a side has none above it, so its date is `missing`. Null: a date is there, or nothing at all.
 */
export function emptyDate(side: SheetSide, boxes: readonly CheckedBox[], block: SheetBlock) {
  const own = boxes.filter((box) => box.block === block);
  const isDate = (box: CheckedBox) => fieldOf(box.id).endsWith(".date");
  if (!own.some(isInked) || own.some((box) => isDate(box) && isInked(box))) return null;
  const top = side.rows.reduce((first, row) => (row.rect.y < first.rect.y ? row : first));
  return top.block === block ? "missing" : "sameDay";
}
