// A printed sheet's scan code as one SVG path. Loaded only for a page that prints one, since it brings `qrcode`; the
// app's other codes are `lib/core/qrSvg.ts`'s. Always the smallest symbol (21 parts a side), so each part is as large
// as it can be, with the most correction its text leaves room for: a sheet is photographed creased and stained.
import QRCode from "qrcode";

/** The parts to a side of the smallest symbol. */
export const QR_SIDE = 21;
/** The characters the smallest symbol holds at its highest correction. */
const HIGHEST_FITS = 10;

/** The dark parts of `text`'s code, in units of one part from its corner. Capitals, digits and dashes, 16 at most. */
export const sheetQr = (text: string): string => {
  const { modules } = QRCode.create(text, {
    version: 1,
    errorCorrectionLevel: text.length <= HIGHEST_FITS ? "H" : "Q",
  });
  let path = "";
  for (let y = 0; y < modules.size; y += 1)
    for (let x = 0; x < modules.size; x += 1) {
      if (!modules.get(y, x)) continue;
      const from = x;
      while (x + 1 < modules.size && modules.get(y, x + 1)) x += 1;
      path += `M${from} ${y}h${x + 1 - from}v1h${from - x - 1}z`;
    }
  return path;
};
