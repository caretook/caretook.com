// A PDF made in the test, for the website's PDF reader: typed pages of made-up lines. Never a real file.

/** A line at its place on a page, from the page's top left. */
export type Placed = { x: number; top: number; text: string };
/**
 * A picture on a page, from the page's own top left corner. `broken`: a fax's picture that can't be opened, the
 * kind pdf.js leaves out of what a page draws. `ground`: no picture but the page's own white, painted.
 */
export type Pictured = {
  x: number;
  top: number;
  width: number;
  height: number;
  as: "scan" | "broken" | "ground";
};
const [WIDTH, HEIGHT, MARGIN, SIZE] = [1400, 1000, 40, 12];
/** A picture as large as the page. */
export const wholePage = (as: Pictured["as"] = "scan"): Pictured => ({
  x: 0,
  top: 0,
  width: WIDTH,
  height: HEIGHT,
  as,
});

/** A PDF of made-up pages: each line in Helvetica at its place, from the page's top left, over its pictures. */
export const madeUpPdf = (pages: readonly (readonly (Placed | Pictured)[])[]): Blob => {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${6 + 2 * i} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 4 >>\nstream\npppp\nendstream",
    "<< /Type /XObject /Subtype /Image /ImageMask true /Width 2 /Height 2 /BitsPerComponent 1 /Filter /JBIG2Decode /Length 4 >>\nstream\npppp\nendstream",
  ];
  for (const [i, lines] of pages.entries()) {
    const drawn = lines
      .map((line) => {
        if ("as" in line) {
          const { x, top, width, height, as } = line;
          const foot = HEIGHT - top - height;
          return as === "ground"
            ? `q 1 1 1 rg ${x} ${foot} ${width} ${height} re f Q`
            : `q ${width} 0 0 ${height} ${x} ${foot} cm /${as} Do Q`;
        }
        const { x, top, text } = line;
        const said = text.replace(/[\\()]/g, (mark) => `\\${mark}`);
        return `BT /F1 ${SIZE} Tf ${MARGIN + x} ${HEIGHT - MARGIN - top - SIZE} Td (${said}) Tj ET`;
      })
      .join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /F1 3 0 R >> /XObject << /scan 4 0 R /broken 5 0 R >> >> /Contents ${7 + 2 * i} 0 R >>`,
      `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`,
    );
  }
  let file = "%PDF-1.4\n";
  const starts = objects.map((object, i) => {
    const at = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += starts.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // One byte a character: the pages are plain Latin.
  return new Blob([Uint8Array.from(file, (letter) => letter.charCodeAt(0))], { type: "application/pdf" });
};
