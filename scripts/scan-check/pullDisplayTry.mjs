#!/usr/bin/env node
// Fetches the counts of the display try from the label check (routes/dev/scan-check/displayTryScreen.tsx) and
// prints them: numbers and fixed words, which is all the phone keeps of it. It deletes nothing.
//
//   pnpm scan:display-try

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectedPhone, copyFromPhone, runQuiet } from "./device.mjs";
import { recordingsDir, withTempDir } from "./recordingsDir.mjs";

const PHONE_FILE = "Library/Caches/display-try/result.json";

/** The bar set before any result: a real device, at least 6 snaps, all right on 8 in 10, a wrong number on at most 1 in 10. */
export const passes = (tally, snaps, real) =>
  real && snaps >= 6 && tally.allRight * 10 >= snaps * 8 && tally.wrongNumber * 10 <= snaps;

/** The lines to read: the build, then each kind of device with each way's counts among its snaps. */
export function report(result) {
  const lines = [`build ${result.build}`];
  for (const [key, snaps] of Object.entries(result.snaps)) {
    lines.push(`${key}: ${snaps} ${snaps === 1 ? "snap" : "snaps"}`);
    for (const [arm, tally] of Object.entries(result.tallies[key] ?? {}))
      lines.push(
        `  ${arm}: all right ${tally.allRight}, some missing ${tally.someMissing}, a wrong number ${tally.wrongNumber}, ` +
          `nothing ${tally.nothing}, failed ${tally.failed}${passes(tally, snaps, key.endsWith(" real")) ? " · passes" : ""}`,
      );
  }
  const stills = Object.entries(result.stills ?? {}).map(([by, count]) => `${by} ${count}`);
  if (stills.length) lines.push(`stills taken by: ${stills.join(", ")}`);
  const failed = Object.entries(result.failed ?? {}).map(([why, count]) => `${why} ${count}`);
  if (failed.length) lines.push(`no photo: ${failed.join(", ")}`);
  if (lines.length === 1) lines.push("no snap counted yet");
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const phone = connectedPhone(runQuiet);
    await withTempDir(recordingsDir(), (temp) => {
      const file = join(temp, "display-try.json");
      try {
        copyFromPhone(runQuiet, phone, PHONE_FILE, file);
      } catch {
        throw new Error("No counts on the phone: use 'Try a device's display' in Label check first.");
      }
      const result = JSON.parse(readFileSync(file, "utf8"));
      if (result.kind !== "caretook-display-try") throw new Error("That file isn't a display try's counts.");
      console.log(report(result));
    });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
