import type { FixtureLabel, LabelSize } from "@caretook/data/scan-labels";

// A made-up label as a photo and as a PDF, for the check to read as files.

const SIZES: Record<LabelSize, number> = { tiny: 26, small: 30, body: 36, large: 44 };
const FACES: Record<FixtureLabel["look"], string> = {
  sans: "Arial",
  narrow: "Arial Narrow",
  mono: "Courier New",
};
const WIDTH = 1200;

/** The label drawn as a JPEG. */
export async function drawLabel(label: FixtureLabel) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = 120 + label.lines.reduce((sum, line) => sum + SIZES[line.size] * 1.35, 0);
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = "#000";
  let y = 60;
  for (const { text, size } of label.lines) {
    y += SIZES[size] * 1.35;
    pen.font = `${size === "large" ? "bold " : ""}${SIZES[size]}px "${FACES[label.look]}"`;
    pen.fillText(text, 60, y);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  return { blob: blob!, width: canvas.width, height: canvas.height };
}

const ascii = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0) & 0xff);

/** A PDF of one page from its objects, the page's picture or words among them. */
const pdfOf = (objects: readonly (string | Uint8Array<ArrayBuffer>)[][]) => {
  const parts: Uint8Array<ArrayBuffer>[] = [ascii("%PDF-1.4\n")];
  const starts: number[] = [];
  let at = parts[0]!.length;
  const push = (part: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof part === "string" ? ascii(part) : part;
    parts.push(bytes);
    at += bytes.length;
  };
  objects.forEach((object, i) => {
    starts.push(at);
    push(`${i + 1} 0 obj\n`);
    object.forEach(push);
    push("\nendobj\n");
  });
  const table = at;
  const rows = starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("");
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
};
const pageObjects = (resources: string, words: string) => [
  ["<< /Type /Catalog /Pages 2 0 R >>"],
  ["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
  [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << ${resources} >> >>`],
  [`<< /Length ${words.length} >>\nstream\n${words}\nendstream`],
];

/** A picture as a PDF with no text of its own, as a scanner makes. */
export async function jpegPdf({ blob, width, height }: Awaited<ReturnType<typeof drawLabel>>) {
  const jpeg = new Uint8Array(await blob.arrayBuffer());
  const tall = Math.round((500 * height) / width);
  return pdfOf([
    ...pageObjects("/XObject << /P 5 0 R >>", `q 500 0 0 ${tall} 56 ${740 - tall} cm /P Do Q`),
    [
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${Math.floor(height)} /ColorSpace /DeviceRGB ` +
        `/BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      jpeg,
      "\nendstream",
    ],
  ]);
}

/** A PDF with its own text, as a pharmacy's site gives. */
export function textPdf(label: FixtureLabel) {
  const words = label.lines
    .map(({ text }, i) => `BT /F 12 Tf 60 ${720 - i * 18} Td (${text.replace(/[\\()]/g, "\\$&")}) Tj ET`)
    .join("\n");
  return pdfOf([
    ...pageObjects("/Font << /F 5 0 R >>", words),
    ["<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"],
  ]);
}
