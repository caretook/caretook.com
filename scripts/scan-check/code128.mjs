// A Code 128 barcode, drawn here: the printed labels' code (makeLabels.mjs), which the phone's reader gives back
// with the label's rows. Code set B only: letters, digits and marks.

/** Each symbol's bars and gaps in turn, in modules: 0 to 102 are values, 104 starts set B, 106 stops. */
const WIDTHS = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 " +
  "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 " +
  "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 " +
  "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 " +
  "111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 " +
  "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112"
).split(" ");
const START_B = 104;
const STOP = 106;

/** The symbols of a value in set B: start, each character, the check symbol, stop. */
export function code128Symbols(value) {
  const values = [...value].map((character) => {
    const code = character.charCodeAt(0) - 32;
    if (character.length !== 1 || code < 0 || code > 95)
      throw new Error("a character Code 128's set B doesn't have");
    return code;
  });
  if (!values.length) throw new Error("nothing to draw");
  const check = values.reduce((sum, one, i) => sum + one * (i + 1), START_B) % 103;
  return [START_B, ...values, check, STOP];
}

/** The widths of a value's bars and gaps in turn, a bar first, in modules. */
export const code128 = (value) => code128Symbols(value).flatMap((symbol) => [...WIDTHS[symbol]].map(Number));

/** The quiet zone a reader needs on each side, in modules. */
export const QUIET = 10;

/** The barcode as an SVG picture, `height` high in the same units as its modules, with its quiet zones. */
export function code128Svg(value, height) {
  const widths = code128(value);
  let x = QUIET;
  const bars = widths.flatMap((width, i) => {
    const bar = i % 2 === 0 ? [`<rect x="${x}" y="0" width="${width}" height="${height}"/>`] : [];
    x += width;
    return bar;
  });
  const wide = x + QUIET;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${height}" preserveAspectRatio="none" role="img" aria-label="${value}"><rect width="${wide}" height="${height}" fill="#fff"/>${bars.join("")}</svg>`;
}
