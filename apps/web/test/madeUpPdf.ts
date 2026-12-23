// A PDF made in the test, for the website's PDF reader: typed pages of made-up lines. Never a real file.

/** A line at its place on a page, from the page's top left. */
export type Placed = { x: number; top: number; text: string };
const [WIDTH, HEIGHT, MARGIN, SIZE] = [1400, 1000, 40, 12];

/** A PDF of typed pages: each line in Helvetica at its place, from the page's top left. */
export const madeUpPdf = (pages: readonly (readonly Placed[])[]): Blob => {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  for (const [i, lines] of pages.entries()) {
    const drawn = lines
      .map(({ x, top, text }) => {
        const said = text.replace(/[\\()]/g, (mark) => `\\${mark}`);
        return `BT /F1 ${SIZE} Tf ${MARGIN + x} ${HEIGHT - MARGIN - top - SIZE} Td (${said}) Tj ET`;
      })
      .join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDTH} ${HEIGHT}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`,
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
