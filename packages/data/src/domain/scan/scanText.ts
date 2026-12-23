import { STRENGTH_UNITS } from "../medications/medicationWords";

/** Where a line sits, in any units that stay the same for one capture. */
export type ScanBox = { x: number; y: number; width: number; height: number };

/**
 * One printed line as read. `id`: the reader's own, the same while it follows the line. `tilt`: how far it leans,
 * in radians, clockwise; its box is then its own width and height round its middle, not yet turned level. `part`:
 * a piece of a row whose rest was seen but couldn't be joined to it.
 */
export type ScanLine = { text: string; box?: ScanBox; id?: string; tilt?: number; part?: true };

/** A barcode's digits (or a square code's text) and its kind, as the reader names it ("ean13"). */
export type ScanBarcode = { value: string; kind: string };

/** What any source gives (the live camera, a photo, a PDF): lines top to bottom, and barcodes. */
export type ScanText = { lines: readonly ScanLine[]; barcodes: readonly ScanBarcode[] };

/**
 * Words, a number apart from its letters, so "10MG" and "10 mg" are the same. A number keeps the marks in it:
 * "2.5", "1/2" and ".5" are none of 25, 12 and 5.
 */
export const scanTokens = (text: string): string[] =>
  text.toLowerCase().match(/\p{L}+|(?:(?<![\p{L}\p{N}])\.)?\p{N}+(?:[.,/-]\p{N}+)*/gu) ?? [];

export const isNumber = (token: string) => /\p{N}/u.test(token);
const UNIT = new RegExp(`^(?:${STRENGTH_UNITS}|l)$`);
export const isUnit = (token: string) => UNIT.test(token);

/** The lines as they stand once the label is turned level, top to bottom: a hand never holds one so. */
export function level<Line extends ScanLine>(lines: readonly Line[]): Line[] {
  const tilts = lines.flatMap(({ tilt }) => (tilt === undefined ? [] : [tilt])).sort((a, b) => a - b);
  const tilt = tilts[Math.floor(tilts.length / 2)];
  if (!tilt) return [...lines];
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const turned = lines.map((line) => {
    if (!line.box) return line;
    const { width, height } = line.box;
    const [x, y] = [line.box.x + width / 2, line.box.y + height / 2];
    const box = { x: x * cos + y * sin - width / 2, y: y * cos - x * sin - height / 2, width, height };
    return { ...line, box };
  });
  const down = ({ box }: Line) => (box ? box.y + box.height / 2 : 0);
  return turned.sort((a, b) => down(a) - down(b));
}

/** The lines as one text, a line each. */
export const scanLinesText = (text: Pick<ScanText, "lines">) =>
  text.lines.map((line) => line.text).join("\n");
