#!/usr/bin/env node
// The made-up labels as a page, for the phone's own check (ops/native-apps.md):
// some in turn, large, on a plain ground, for this Mac's screen, a few turning like a bottle; and all of them
// at a real label's size, to print once.
//
//   node scripts/scan-check/makeLabels.mjs   writes apps/web/build/scan-labels.html (?print to print)
//   node scripts/scan-check/makeLabels.mjs --sheet   (pnpm scan:sheet) writes apps/web/build/scan-labels-sheet.html:
//       the print labels to cut out and tape over a bottle's own, each with the code that names it

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCAN_LABELS, SHOWN_LABELS } from "../../packages/data/src/domain/scan/labels.fixture.ts";
import { PRINT_LABELS, printCode } from "../../packages/data/src/domain/scan/printLabels.fixture.ts";
import { code128Svg } from "./code128.mjs";

/** How long each label stays, a turned one before and after its turn, and the bare ground between two. */
const SHOWN_MS = 5000;
const SIDE_MS = 1400;
const TURN_MS = 3400;
const HALF_MS = 2800;
const BARE_MS = 700;

const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const label = ({ id, look, lines }) =>
  `<div class="label ${look}" id="${id}">${lines.map(({ text, size }) => `<p class="${size}">${escape(text)}</p>`).join("")}</div>`;

export const labelsPage = () => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Labels</title>
<style>
  body { margin: 0; background: #fff; color: #000; font-family: Arial, sans-serif }
  .label { box-sizing: border-box; line-height: 1.3 }
  .label p { margin: 0; white-space: pre-wrap }
  .narrow { font-family: "Arial Narrow", Arial, sans-serif } .mono { font-family: "Courier New", monospace }
  .tiny { font-size: .72em } .small { font-size: .83em } .body { font-size: 1em } .large { font-size: 1.22em; font-weight: 700 }
  body:not(.print) { display: grid; place-items: center; height: 100vh; overflow: hidden; cursor: none; font-size: min(3.6vh, 2vw) }
  body:not(.print) .label { grid-area: 1 / 1; visibility: hidden }
  body:not(.print) .label.on { visibility: visible }
  /* A bottle's window: three fifths of the label's width, sliding along it. */
  body:not(.print) .label.side { clip-path: inset(0 40% 0 0) }
  body:not(.print) .label.side.turned { clip-path: inset(0 0 0 40%); translate: -40%; transition: clip-path ${TURN_MS}ms linear, translate ${TURN_MS}ms linear }
  .print .label { width: 95mm; font-size: 9pt; padding: 3mm; margin: 6mm; border: .3mm dashed #888; break-inside: avoid }
</style>
<body>${SCAN_LABELS.map(label).join("\n")}
<script>
  const shown = ${JSON.stringify(SHOWN_LABELS)};
  if (location.search === "?print") document.body.className = "print";
  else {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const run = async () => {
      for (let i = 0; ; i = (i + 1) % shown.length) {
        const { id, turn } = shown[i];
        const label = document.getElementById(id);
        const rows = (from, to) => [...label.children].forEach((row, k) => (row.hidden = k < from || k >= to));
        label.classList.add("on");
        if (turn === "side") {
          label.classList.add("side");
          await wait(${SIDE_MS});
          label.classList.add("turned");
          await wait(${TURN_MS + SIDE_MS});
        } else if (turn) {
          rows(0, turn.rows);
          await wait(${HALF_MS});
          rows(turn.rows, Infinity);
          await wait(${HALF_MS});
        } else await wait(${SHOWN_MS});
        label.classList.remove("on", "side", "turned");
        rows(0, Infinity);
        await wait(${BARE_MS});
      }
    };
    void run();
  }
</script>
</html>
`;

/** The widths the sheet prints each label at, in millimetres: a small bottle's label, a usual one, a large one. */
export const SHEET_WIDTHS_MM = [45, 60, 80];
const PAD_MM = 2;
const CODE_HEIGHT_MM = 6;
/** No label is printed larger than this, however short its rows. */
const MOST_PT = 10;
const MM_PER_PT = 25.4 / 72;
/** How wide a row prints, in its letter size: Arial's capitals, small letters, digits and marks, erring wide. */
const rowEms = (text, look) => {
  if (look === "mono") return text.length * 0.61;
  const ems = [...text].reduce(
    (sum, letter) =>
      sum + (/[A-Z]/.test(letter) ? 0.72 : /[a-z]/.test(letter) ? 0.56 : /\d/.test(letter) ? 0.58 : 0.34),
    0,
  );
  return ems * (look === "narrow" ? 0.84 : 1);
};
const SIZE = { tiny: 0.72, small: 0.83, body: 1, large: 1.22 * 1.06 };
/** Below this a printer's letters run together: a label that would need less at a width isn't printed at it. */
const LEAST_PT = 5;

/** The letter size at which a label's widest row fits a width, in points. */
const fitPt = ({ look, lines }, widthMm) => {
  const widest = Math.max(...lines.map(({ text, size }) => rowEms(text, look) * SIZE[size]));
  return Math.min(MOST_PT, (widthMm - 2 * PAD_MM) / widest / MM_PER_PT);
};

/** The print labels a width can hold: all of them at the widest. */
export const sheetLabels = (widthMm) =>
  PRINT_LABELS.filter((one) => widthMm === Math.max(...SHEET_WIDTHS_MM) || fitPt(one, widthMm) >= LEAST_PT);

const sheetLabel = (one, widthMm) =>
  `<figure><div class="cut" style="width:${widthMm}mm"><div class="label ${one.look}" style="font-size:${fitPt(one, widthMm).toFixed(2)}pt">${one.lines
    .map(({ text, size }) => `<p class="${size}">${escape(text)}</p>`)
    .join(
      "",
    )}</div>${code128Svg(printCode(one), CODE_HEIGHT_MM)}</div><figcaption>${escape(one.id)}, ${widthMm} mm</figcaption></figure>`;

/**
 * The print labels on one sheet, each at up to three widths (a label with a long row isn't printed for a small
 * bottle), still: cut along the dashes, tape one over a bottle's own
 * label and barcode so that nothing of either shows, and record it. For Letter and A4 alike; no label is split
 * over two pages. The code under each tells a recording which label it is.
 */
export const printSheet = () => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Labels to print</title>
<style>
  @page { margin: 10mm }
  body { margin: 0; background: #fff; color: #000; font-family: Arial, sans-serif }
  header { font-size: 9pt; margin-bottom: 4mm }
  header .rule { width: 50mm; border-top: .3mm solid #000; margin-top: 1mm }
  main { display: flex; flex-wrap: wrap; gap: 5mm; align-items: flex-start }
  figure { margin: 0; break-inside: avoid }
  figcaption { font-size: 6pt; color: #666; margin-top: .5mm }
  .cut { box-sizing: border-box; padding: ${PAD_MM}mm; border: .3mm dashed #888 }
  .cut svg { display: block; width: 100%; max-width: 40mm; height: ${CODE_HEIGHT_MM}mm; margin: 1.5mm auto 0 }
  .label { line-height: 1.3 }
  .label p { margin: 0; white-space: pre }
  .narrow { font-family: "Arial Narrow", Arial, sans-serif } .mono { font-family: "Courier New", monospace }
  .tiny { font-size: .72em } .small { font-size: .83em } .body { font-size: 1em } .large { font-size: 1.22em; font-weight: 700 }
</style>
<body>
<header>Made-up labels for the label check. Print at 100%, not "fit to page": the line below is 50 mm long. Cut along the dashes; tape one over a bottle's own label and barcode, so that nothing of either shows.<div class="rule"></div></header>
<main>
${SHEET_WIDTHS_MM.flatMap((width) => sheetLabels(width).map((one) => sheetLabel(one, width))).join("\n")}
</main>
</html>
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sheet = process.argv[2] === "--sheet";
  const name = sheet ? "scan-labels-sheet.html" : "scan-labels.html";
  const out = fileURLToPath(new URL(`../../apps/web/build/${name}`, import.meta.url));
  mkdirSync(fileURLToPath(new URL("../../apps/web/build/", import.meta.url)), { recursive: true });
  writeFileSync(out, sheet ? printSheet() : labelsPage());
  console.log(out);
}
