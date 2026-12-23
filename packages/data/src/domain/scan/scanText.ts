/** Where a line sits, in any units that stay the same for one capture. */
export type ScanBox = { x: number; y: number; width: number; height: number };

/** One printed line as read. `id`: the reader's own, the same while it follows the line. */
export type ScanLine = { text: string; box?: ScanBox; id?: string };

/** A barcode's digits (or a square code's text) and its kind, as the reader names it ("ean13"). */
export type ScanBarcode = { value: string; kind: string };

/** What any source gives (the live camera, a photo, a PDF): lines top to bottom, and barcodes. */
export type ScanText = { lines: readonly ScanLine[]; barcodes: readonly ScanBarcode[] };

/** Words, a number apart from its letters, so "10MG" and "10 mg" are the same. */
export const scanTokens = (text: string): string[] => text.toLowerCase().match(/\p{L}+|\p{N}+/gu) ?? [];

/** The lines as one text, a line each. */
export const scanLinesText = (text: Pick<ScanText, "lines">) =>
  text.lines.map((line) => line.text).join("\n");
