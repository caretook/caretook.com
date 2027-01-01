#!/usr/bin/env node
// Fetches the counts of the phone's own model's try from the label check (routes/dev/scan-check/modelTryScreen.tsx)
// and prints them: numbers and fixed words, which is all the phone keeps of it.
//
//   pnpm scan:model-try [--phone "<name>"]

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectedPhone, copyFromPhone, phoneArg, runQuiet } from "./device.mjs";
import { recordingsDir, withTempDir } from "./recordingsDir.mjs";

const PHONE_FILE = "Library/Caches/model-try/result.json";

const median = (values) =>
  values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : 0;

/** The lines to read: the phone and its build, a wording and job each, then what each question came to. */
export function report(result) {
  const lines = [
    `build ${result.build}, iOS ${result.system}, model ${result.model ? "available" : "NOT available"}, ${result.done ? "run whole" : "run NOT finished"}`,
  ];
  for (const [key, tally] of Object.entries(result.tallies)) {
    const refused = Object.entries(tally.refused).map(([kind, count]) => `${kind} ${count}`);
    lines.push(
      `${key}: asked ${tally.asked}, answered ${tally.answered}, refused ${tally.asked - tally.answered}` +
        `${refused.length ? ` (${refused.join(", ")})` : ""}; right ${tally.right}, wrong ${tally.wrong}; ` +
        `controls none ${tally.controlNone}, pointed ${tally.controlPointed}; ` +
        `median ${median(tally.seconds).toFixed(1)} s, longest ${Math.max(0, ...tally.seconds).toFixed(1)} s`,
    );
  }
  for (const [wording, outcomes] of Object.entries(result.outcomes))
    lines.push(
      `${wording}: ${Object.entries(outcomes)
        .map(([id, outcome]) => `${id} ${outcome}`)
        .join(", ")}`,
    );
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const phone = connectedPhone(runQuiet, phoneArg(process.argv.slice(2)).wanted);
    await withTempDir(recordingsDir(), (temp) => {
      const file = join(temp, "model-try.json");
      try {
        copyFromPhone(runQuiet, phone, PHONE_FILE, file);
      } catch {
        throw new Error("No counts on the phone: run 'Try the phone's own model' in Label check first.");
      }
      const result = JSON.parse(readFileSync(file, "utf8"));
      if (result.kind !== "caretook-model-try") throw new Error("That file isn't a model try's counts.");
      console.log(report(result));
    });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
