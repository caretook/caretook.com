#!/usr/bin/env node
// The made-up labels as a page, for the phone's own check (ops/native-apps.md):
// some in turn, large, on a plain ground, for this Mac's screen, a few turning like a bottle; and all of them
// at a real label's size, to print once.
//
//   node scripts/scan-check/makeLabels.mjs   writes apps/web/build/scan-labels.html (?print to print)

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCAN_LABELS, SHOWN_LABELS } from "../../packages/data/src/domain/scan/labels.fixture.ts";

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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = fileURLToPath(new URL("../../apps/web/build/scan-labels.html", import.meta.url));
  mkdirSync(fileURLToPath(new URL("../../apps/web/build/", import.meta.url)), { recursive: true });
  writeFileSync(out, labelsPage());
  console.log(out);
}
