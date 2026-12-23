#!/usr/bin/env node
// The made-up labels as a page, for the phone's own check (ops/native-apps.md):
// each in turn, large, on a plain ground, for this Mac's screen; and all of them
// at a real label's size, to print once.
//
//   node scripts/scan-check/makeLabels.mjs   writes apps/web/build/scan-labels.html (?print to print)

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCAN_LABELS } from "../../packages/data/src/domain/scan/labels.fixture.ts";

/** How long each label stays, and the bare ground between two. */
const SHOWN_MS = 6000;
const BARE_MS = 700;

const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const label = ({ look, lines }) =>
  `<div class="label ${look}">${lines.map(({ text, size }) => `<p class="${size}">${escape(text)}</p>`).join("")}</div>`;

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
  .print .label { width: 95mm; font-size: 9pt; padding: 3mm; margin: 6mm; border: .3mm dashed #888; break-inside: avoid }
</style>
<body>${SCAN_LABELS.map(label).join("\n")}
<script>
  const labels = [...document.querySelectorAll(".label")];
  if (location.search === "?print") document.body.className = "print";
  else {
    let i = -1;
    const next = () => {
      labels[i]?.classList.remove("on");
      setTimeout(() => {
        i = (i + 1) % labels.length;
        labels[i].classList.add("on");
        setTimeout(next, ${SHOWN_MS});
      }, ${BARE_MS});
    };
    next();
  }
</script>
</html>
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = fileURLToPath(new URL("../../apps/web/build/scan-labels.html", import.meta.url));
  mkdirSync(fileURLToPath(new URL("../../apps/web/build/", import.meta.url)), { recursive: true });
  writeFileSync(out, labelsPage());
  console.log(out);
}
