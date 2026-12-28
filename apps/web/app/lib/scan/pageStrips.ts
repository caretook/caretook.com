import type { ScanLine, ScanStrip } from "@caretook/data/domain";

import { joinStrips } from "@caretook/data/domain";
import { fitWithin, jpegBase64, PHOTO_MAX_SIDE } from "~/lib/documents/documentFile";
import { errorKind } from "./errorKind";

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
 * The picture's two bands, each drawn `STRIP_WIDTH` wide from the photo as taken; none where the photo is no
 * wider than what the reader had already (`readWidth`: nothing more to see). `top` and `height` are in the
 * bands' own scale.
 */
export const cutBands = (image: ImageBitmap, readWidth: number): Band[] => {
  const width = Math.min(STRIP_WIDTH, image.width);
  if (width <= readWidth * 1.15) return [];
  const scale = width / image.width;
  return bandsOf(image.height).map(({ top, height }) => {
    const tall = Math.round(height * scale);
    const data = jpegBase64(image, { width, height: tall }, { top, tall: height, quality: 0.9 });
    return { data, top: top * scale, height: tall };
  });
};

/**
 * What a photo was cut into: its bands, the longer side of the picture the first reading read, and how many of
 * that picture's pixels one of the bands' is.
 */
export type Cut = { bands: readonly Band[]; longer: number; scale: number };

/**
 * A page's lines from its bands, placed in the first reading's picture, for a photo whose first reading shows small print; null where the photo is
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
  if (joined.length < first.length) return null;
  const { scale } = cut;
  return joined.map(({ box, ...line }) => ({
    ...line,
    ...(box && {
      box: { x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale },
    }),
  }));
}

/**
 * `joinBands` of a photo as it was taken. Nothing is drawn for a photo whose first reading shows no small
 * print (a label). A photo that can't be cut says so in the log, and its first reading stands.
 */
export const readBands = async (
  photo: Blob,
  first: readonly ScanLine[],
  read: (data: string) => Promise<readonly ScanLine[] | null>,
) => {
  let cut: Cut;
  try {
    const image = await createImageBitmap(photo);
    try {
      // The first reading read the photo as `prepareFile` redrew it.
      const fit = fitWithin(image.width, image.height, PHOTO_MAX_SIDE);
      const longer = Math.max(fit.width, fit.height);
      if (!isSmallPrint(first, longer)) return null;
      cut = {
        bands: cutBands(image, fit.width),
        longer,
        scale: fit.width / Math.min(STRIP_WIDTH, image.width),
      };
    } finally {
      image.close();
    }
  } catch (error) {
    console.warn("A page's small print wasn't cut into bands", errorKind(error));
    return null;
  }
  return joinBands(cut, first, read);
};
