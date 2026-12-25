import type { ScanLine, ScanStrip } from "@caretook/data/domain";

import { joinStrips } from "@caretook/data/domain";
import { JPEG_DATA_URL, PHOTO_MAX_SIDE } from "~/lib/documents/documentFile";

// A page's small print read again, larger. The phone's reader is handed a photo at most 2,000 px on its longer
// side, and on a full page that leaves a lab report's values a few pixels high: it gives no value at all for
// some rows. So a page is cut in two bands from the photo as it was taken, each as wide as the reader takes,
// read apart, and the two readings are joined by place. Nothing is kept: the bands go with the read.

/** A band's width in pixels: what the reader reads small print at. */
const STRIP_WIDTH = 2000;
/** How much of a band the next one reads again, so that no row is lost at the cut. */
const OVERLAP = 0.2;
/** Lines this small, of the picture's longer side, are a page's print: a bottle's label is read larger. */
const SMALL_PRINT = 0.0125;
/** As many lines are a page whatever their size. */
const PAGE_LINES = 18;

const middleOf = (all: number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;

/**
 * Whether a photo's first reading is a page whose print the reader saw small: many lines, or lines low for the
 * picture. `longer`: the read picture's longer side, in the lines' own pixels.
 */
export const isSmallPrint = (lines: readonly ScanLine[], longer: number) => {
  const heights = lines.flatMap(({ box }) => (box ? [box.height] : []));
  if (heights.length < 6) return false;
  return heights.length >= PAGE_LINES || middleOf(heights) < longer * SMALL_PRINT;
};

/** Where two overlapping bands of a picture stand: each one's top and height, in the picture's own pixels. */
export const bandsOf = (height: number): { top: number; height: number }[] => {
  const band = Math.round(height / (2 - OVERLAP));
  return [
    { top: 0, height: band },
    { top: height - band, height: band },
  ];
};

/** A band as a JPEG, base64. */
export type Band = { data: string; top: number; height: number };

/**
 * The photo's two bands, each drawn `STRIP_WIDTH` wide from the photo as taken; none where the photo is no
 * wider than what the reader had already (nothing more to see). `top` and `height` are in the bands' own scale.
 */
export async function cutBands(photo: Blob): Promise<Cut> {
  const image = await createImageBitmap(photo);
  try {
    const read = Math.min(1, PHOTO_MAX_SIDE / Math.max(image.width, image.height));
    const longer = Math.max(image.width, image.height) * read;
    const width = Math.min(STRIP_WIDTH, image.width);
    if (width <= image.width * read * 1.15) return { bands: [], longer };
    const scale = width / image.width;
    const bands = bandsOf(image.height).map(({ top, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.round(height * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No 2D canvas");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, top, image.width, height, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.9);
      if (!url.startsWith(JPEG_DATA_URL)) throw new Error("Could not encode the image");
      return { data: url.slice(JPEG_DATA_URL.length), top: top * scale, height: canvas.height };
    });
    return { bands, longer };
  } finally {
    image.close();
  }
}

/** What a photo was cut into: its bands, and the longer side of the picture the first reading read. */
export type Cut = { bands: readonly Band[]; longer: number };

/**
 * A page's lines from its bands, for a photo whose first reading shows small print; null where the photo is
 * read once (a label, a picture with no more to give) or a band can't be read: the first reading stands.
 */
export async function joinBands(
  cut: Cut | null,
  first: readonly ScanLine[],
  read: (data: string) => Promise<readonly ScanLine[] | null>,
): Promise<ScanLine[] | null> {
  if (!cut?.bands.length || !isSmallPrint(first, cut.longer)) return null;
  const strips: ScanStrip[] = [];
  // One after the other: two readings at once would double the memory a 12 MP photo already takes.
  for (const band of cut.bands) {
    const lines = await read(band.data);
    if (!lines) return null;
    strips.push({ top: band.top, height: band.height, lines });
  }
  const joined = joinStrips(strips);
  // Fewer lines than the one reading gave: the bands saw no more, and the first reading stands.
  return joined.length >= first.length ? joined : null;
}

/** `joinBands` of a photo as it was taken. */
export const readBands = async (
  photo: Blob,
  first: readonly ScanLine[],
  read: (data: string) => Promise<readonly ScanLine[] | null>,
) => joinBands(await cutBands(photo).catch(() => null), first, read);
