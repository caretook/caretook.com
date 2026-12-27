import type { ScanBox, ScanLine } from "@caretook/data/domain";

import { lettersApart } from "@caretook/data/domain";
import { errorKind } from "./barcode";
import { drawn } from "./displayPicture";

// One printed row cut out of the still a scan took as it decided, for the question about the value read from it.
// Found in the still's own reading, never by where the live view had it: the hand has moved since. A label names
// the patient too, so nothing but that row is cut, and a row that says more than was read gives no strip.

/** By a field: the row its value was read from, as a picture. In memory only. */
export type RowStrips = Partial<Record<string, Blob>>;

/** A strip is no wider than this, in pixels: a phone's screen shows no more. */
const WIDEST = 1200;
/** The room left round a row, in its own height: less than what parts it from the next. */
const ROOM = 0.2;
/** A row of the still may differ from the row as read by one letter in this many. */
const LETTERS_A_SLIP = 5;

const lettersOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The still's row that says what `row` says, a few letters off; null where none does. */
export function findRow(lines: readonly ScanLine[], row: string): (ScanLine & { box: ScanBox }) | null {
  const said = lettersOf(row);
  if (said.length < 3) return null;
  const most = Math.floor(said.length / LETTERS_A_SLIP);
  let best: { line: ScanLine & { box: ScanBox }; apart: number } | null = null;
  for (const line of lines) {
    const { box } = line;
    if (!box) continue;
    const apart = lettersApart(said, lettersOf(line.text), most);
    if (apart <= most && (!best || apart < best.apart)) best = { line: { ...line, box }, apart };
  }
  return best?.line ?? null;
}

/** Where a row is cut: its middle in the picture, its lean, and the cut's own size in the picture's pixels. */
export const cutOf = ({ box, tilt = 0 }: { box: ScanBox; tilt?: number }) => {
  const room = box.height * ROOM;
  const [width, height] = [box.width + 2 * room, box.height + 2 * room];
  const scale = Math.min(1, WIDEST / width);
  return {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    tilt,
    scale,
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/**
 * The rows these fields were read from, each cut out of the picture and turned level. `rows`: by field, the
 * printed rows as they were read; the first that the picture shows is the one. A field whose row isn't in it has
 * none, and nothing here throws: the words are shown then. `read`: the phone's reading of this very picture, its
 * rows placed in the picture's own pixels as it stands upright, and not turned level.
 */
export async function cutRows(
  picture: Blob,
  rows: Partial<Record<string, readonly string[]>>,
  read: (picture: Blob) => Promise<readonly ScanLine[] | null>,
): Promise<RowStrips> {
  const strips: RowStrips = {};
  try {
    const lines = await read(picture);
    if (!lines?.length) return strips;
    const image = await createImageBitmap(picture, { imageOrientation: "from-image" });
    try {
      for (const [field, printed = []] of Object.entries(rows)) {
        const line = printed.map((row) => findRow(lines, row)).find((one) => one !== null);
        if (!line) continue;
        const cut = cutOf(line);
        strips[field] = drawn(cut, (context) => {
          context.translate(cut.width / 2, cut.height / 2);
          context.scale(cut.scale, cut.scale);
          context.rotate(-cut.tilt);
          context.drawImage(image, -cut.x, -cut.y);
        });
      }
    } finally {
      image.close();
    }
  } catch (error) {
    console.warn("A row wasn't cut out of its picture", errorKind(error));
  }
  return strips;
}
