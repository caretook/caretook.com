// Draws the made-up sample files the seed attaches to Edith Ashgrove's group:
// an insurance card and a pharmacy bottle label (PNG), a medication list and a
// visit summary (PDF), and two pictures for notes (PNG, drawn shapes, no
// photos). Everything on them is the seed's own made-up people and medicines.
//
//   node scripts/project/sample-files.mjs [--out <folder>]
//
// Writes under $TMPDIR (`caretook-sample-files`), never the repo: no picture
// or PDF is committed. Then `node scripts/project/screenshots-upload.mjs
// --samples <folder>` uploads them (ops/runbook.md, "Marketing pictures").
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** Where the drawer writes the files and the uploader's `--samples` reads them. */
export const SAMPLES_DIR = join(tmpdir(), "caretook-sample-files");

const page = (body, css = "") =>
  `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font-family:Helvetica,Arial,sans-serif;color:#1f2937}${css}</style>${body}`;

const card = page(
  `<div class="c"><div class="top"><b>HEALTH INSURANCE</b><span>Sample Plan</span></div>
<p class="l">Name</p><p class="v">EDITH ASHGROVE</p>
<p class="l">Member number</p><p class="v">1AB2-CD3-EF45</p>
<div class="row"><div><p class="l">Part A</p><p class="v">01-01-2020</p></div><div><p class="l">Part B</p><p class="v">01-01-2020</p></div></div>
<p class="n">Made up for a demo. Not a real card.</p></div>`,
  `body{background:#e5e7eb;padding:20px}.c{width:680px;height:420px;border-radius:18px;background:linear-gradient(135deg,#fff 0 70%,#dbeafe);border:3px solid #1d4ed8;padding:28px}
.top{display:flex;justify-content:space-between;color:#1d4ed8;font-size:26px;margin-bottom:18px}.l{margin:10px 0 0;font-size:14px;color:#6b7280}.v{margin:2px 0;font-size:28px;font-weight:bold}
.row{display:flex;gap:60px}.n{margin-top:20px;font-size:13px;color:#6b7280}`,
);

const label = page(
  `<div class="b"><div class="h">Parkside Pharmacy</div><p>12 Example Street, Madeupville</p>
<p class="big">EDITH ASHGROVE</p><p class="big">Lisinopril 10 mg tablets</p><p>Take one tablet by mouth once a day in the morning.</p>
<p>Qty: 30 &nbsp; Refills: 2 &nbsp; Rx 0001234</p><p class="n">Made up for a demo. Not a real prescription.</p></div>`,
  `body{background:#9a3412;padding:30px}.b{width:520px;background:#fff;border-radius:10px;padding:22px;border-top:30px solid #16a34a;font-size:19px}
.h{font-size:28px;font-weight:bold;color:#166534}.big{font-size:24px;font-weight:bold}.n{font-size:13px;color:#6b7280}`,
);

const medicationList = page(
  `<h1>Medication list</h1><p>Edith Ashgrove &middot; made up for a demo, not real health information</p>
<table><tr><th>Medication</th><th>Dose</th><th>When</th></tr>
<tr><td>Lisinopril</td><td>10 mg</td><td>Morning</td></tr><tr><td>Metformin</td><td>500 mg</td><td>With breakfast and supper</td></tr>
<tr><td>Latanoprost eye drops</td><td>1 drop each eye</td><td>Bedtime</td></tr><tr><td>Vitamin D3</td><td>1000 IU</td><td>Morning</td></tr></table>
<p>Pharmacy: Parkside Pharmacy</p>`,
  `body{padding:48px;font-size:16px}h1{color:#1d4ed8}table{border-collapse:collapse;width:100%;margin:20px 0}th,td{border:1px solid #9ca3af;padding:10px;text-align:left}th{background:#e5e7eb}`,
);

const visitSummary = page(
  `<h1>Visit summary</h1><p>Patient: Edith Ashgrove &middot; made up for a demo</p>
<h2>Reason for visit</h2><p>Routine check of blood pressure and blood sugar.</p>
<h2>What we talked about</h2><ul><li>Blood pressure was steady; keep the morning Lisinopril.</li><li>Keep taking Metformin with meals.</li><li>Walk a little each day with the walker.</li></ul>
<h2>Next steps</h2><p>Come back in three months. Ask Parkside Pharmacy about a 90-day supply.</p>`,
  `body{padding:48px;font-size:16px}h1{color:#1d4ed8}h2{margin-top:24px;font-size:18px}`,
);

const organiser = page(
  `<div class="box">${["M", "T", "W", "T", "F", "S", "S"].map((d) => `<div class="c"><b>${d}</b><i class="p a"></i><i class="p"></i></div>`).join("")}</div>`,
  `body{background:#f3f4f6;padding:40px}.box{display:flex;gap:10px;background:#60a5fa;padding:24px;border-radius:20px;width:840px}.c{flex:1;background:#fff;border-radius:10px;height:200px;padding:10px;text-align:center}
.p{display:block;width:34px;height:20px;border-radius:12px;background:#f59e0b;margin:24px auto}.p.a{background:#ef4444}`,
);

const walker = page(
  `<div class="w"><div class="door"><i></i></div><svg viewBox="0 0 300 300" width="300" height="300"><g stroke="#6b7280" stroke-width="10" fill="none" stroke-linecap="round"><path d="M60 80h180M70 80v170M230 80v170M70 160h160"/></g><g fill="#374151"><circle cx="70" cy="258" r="10"/><circle cx="230" cy="258" r="10"/></g></svg></div>`,
  `body{background:#e5e7eb;padding:30px}.w{display:flex;align-items:flex-end;gap:30px;background:#fef3c7;width:640px;height:420px;padding:20px;border-radius:12px}.door{width:200px;height:380px;background:#92400e;border-radius:6px;position:relative}.door i{position:absolute;right:16px;top:190px;width:16px;height:16px;border-radius:50%;background:#fcd34d}`,
);

/**
 * The six samples: file name, how it is drawn, and what the seed does with it
 * (`kind`: a document kind or `entry`; `slot`: where it belongs).
 */
export const SAMPLES = [
  {
    name: "insurance-card",
    ext: "png",
    mime: "image/png",
    kind: "insurance",
    displayName: "Insurance card",
    slot: "profile-insurance",
    html: card,
  },
  {
    name: "pharmacy-label",
    ext: "png",
    mime: "image/png",
    kind: "other",
    displayName: "Pharmacy label, Lisinopril",
    slot: "profile-label",
    html: label,
  },
  {
    name: "medication-list",
    ext: "pdf",
    mime: "application/pdf",
    kind: "other",
    displayName: "Medication list",
    slot: "profile-medication-list",
    html: medicationList,
  },
  {
    name: "visit-summary",
    ext: "pdf",
    mime: "application/pdf",
    kind: "other",
    displayName: "Visit summary",
    slot: "profile-visit-summary",
    html: visitSummary,
  },
  {
    name: "pill-organiser",
    ext: "png",
    mime: "image/png",
    kind: "entry",
    displayName: "Pill organiser",
    slot: "note-pill-organiser",
    html: organiser,
  },
  {
    name: "walker-by-door",
    ext: "png",
    mime: "image/png",
    kind: "entry",
    displayName: "Walker by the door",
    slot: "note-walker",
    html: walker,
  },
];

/** The file name a sample is written and uploaded as. @param {{ name: string, ext: string }} sample */
export const sampleFile = ({ name, ext }) => `${name}.${ext}`;

/** Draws every sample into `out` (made if missing) with Playwright's Chromium. @param {string} out */
export async function drawSamples(out = SAMPLES_DIR) {
  mkdirSync(out, { recursive: true });
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  try {
    for (const sample of SAMPLES) {
      const tab = await browser.newPage({ viewport: { width: 900, height: 640 } });
      await tab.setContent(sample.html);
      const path = join(out, sampleFile(sample));
      if (sample.ext === "pdf") await tab.pdf({ path, format: "A4" });
      else await tab.screenshot({ path, fullPage: true });
      await tab.close();
      console.log(`drew ${path}`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  drawSamples(values.out ?? SAMPLES_DIR).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
