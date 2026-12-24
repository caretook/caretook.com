#!/usr/bin/env node
// A made-up lab report as a PDF with text of its own, to try the website's scan by hand: one of the rules'
// made-up reports (labPages.fixture.ts), typed at its places. No real report, and none is kept in the repo.
//
//   node scripts/scan-check/labPdf.mjs <file.pdf> [page id]   (L10WholeReportPdf when no id is given)

import { writeFileSync } from "node:fs";
import { madeUpPdf } from "../../apps/web/test/madeUpPdf.ts";
import { LAB_PAGES } from "../../packages/data/src/domain/scan/labPages.fixture.ts";

const [file, id = "L10WholeReportPdf"] = process.argv.slice(2);
const report = LAB_PAGES.find((page) => page.id === id);
const placed = report?.lines.every((line) => line.box);
if (!file || !report || !placed) {
  const ids = LAB_PAGES.filter((page) => page.lines.every((line) => line.box)).map((page) => page.id);
  console.error(`usage: node scripts/scan-check/labPdf.mjs <file.pdf> [${ids.join(" | ")}]`);
  process.exit(1);
}
const sheets = [];
for (const { text, box, page = 0 } of report.lines)
  (sheets[page] ??= []).push({ x: box.x, top: box.y, text });
writeFileSync(file, Buffer.from(await madeUpPdf(sheets).arrayBuffer()));
console.log(`${file}: ${id}, ${report.rows.length} values, ${sheets.length} page(s)`);
