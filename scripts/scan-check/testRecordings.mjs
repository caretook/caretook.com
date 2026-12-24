// Recordings for the scan-check tests: of a made-up print label, as a phone would give one.

import { PRINT_LABELS, printCode } from "../../packages/data/src/domain/scan/printLabels.fixture.ts";
import { RECORDING_KIND } from "./checkRecordings.mjs";

/** A recording of a print label held still with its code in view, in the form that may be committed. */
export function printedRecording(id = "Hyphen") {
  const label = PRINT_LABELS.find((one) => one.id === id);
  const lines = label.lines.map(({ text }, i) => ({
    text,
    id: `r${i}`,
    box: { x: 10, y: 20 * i, width: 10 * text.length, height: 20 },
  }));
  return {
    kind: RECORDING_KIND,
    version: 1,
    day: "2026-12-23",
    frames: [{ at: 0, text: { lines, barcodes: [{ kind: "code128", value: printCode(label) }] } }],
    reads: [200, 400, 600, 800],
    code: printCode(label),
  };
}

/** The same as the phone saves it: with what it read and what the person said. */
export const phoneRecording = (id) => ({
  ...printedRecording(id),
  header: { appCommit: "abc1234", userAgent: "Mozilla/5.0 (iPhone)" },
  reading: { values: { quantity: "90" }, unsure: [] },
  states: { quantity: "right" },
});
