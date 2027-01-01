#!/usr/bin/env node
// Fetches the counts of the display try from the label check (routes/dev/scan-check/displayTryScreen.tsx) and
// prints them, numbers and fixed words; and copies the photos the person counted, with their notes, into the
// private folder beside the recordings (docs/domain/scan-recordings.md): kept there to be read again, never
// committed. It deletes nothing, here or on the phone.
//
//   pnpm scan:display-try [--phone "<name>"]

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DISPLAY_TRY_KIND,
  PHOTOS_FOLDER,
  RESULT_FILE,
  RESULT_FOLDER,
} from "../../apps/web/app/routes/dev/scan-check/displayTryNames.ts";
import { connectedPhone, copyFromPhone, filesOnPhone, phoneArg, runQuiet } from "./device.mjs";
import {
  DISPLAY_PHOTOS_FOLDER,
  isModelName,
  isPhotoName,
  keepPhoto,
  photoNames,
  recordingsDir,
  withTempDir,
} from "./recordingsDir.mjs";

const PHONE_FILE = `Library/Caches/${RESULT_FOLDER}/${RESULT_FILE}`;
/** Not the cache, which the phone may empty: the app's own support folder, kept out of its backups. */
const PHONE_PHOTOS = `Library/Application Support/${PHOTOS_FOLDER}`;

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
  if (result.photosOutOfBackups !== undefined)
    lines.push(
      `kept photos stay out of the phone's backups, as the phone says: ${result.photosOutOfBackups ? "yes" : "NO"}`,
    );
  if (lines.length === 1) lines.push("no snap counted yet");
  return lines.join("\n");
}

/** Copies the kept photos and notes the folder doesn't have yet. Says how many the phone has, and how many came. */
export function fetchPhotos(run, phone, dir, temp) {
  // No list is not an empty one: the folder isn't there yet (no photo kept), or couldn't be read.
  const listed = filesOnPhone(run, phone, PHONE_PHOTOS);
  if (!listed) return { onPhone: null, fetched: 0 };
  const there = listed.filter(isPhotoName);
  const here = new Set(photoNames(dir));
  let fetched = 0;
  for (const name of there) {
    if (here.has(name) && !isModelName(name)) continue;
    const file = join(temp, name);
    copyFromPhone(run, phone, `${PHONE_PHOTOS}/${name}`, file);
    keepPhoto(dir, name, file);
    fetched += 1;
  }
  return { onPhone: there.filter((name) => name.endsWith(".json") && !isModelName(name)).length, fetched };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const phone = connectedPhone(runQuiet, phoneArg(process.argv.slice(2)).wanted);
    await withTempDir(recordingsDir(), (temp) => {
      const file = join(temp, "display-try.json");
      try {
        copyFromPhone(runQuiet, phone, PHONE_FILE, file);
      } catch {
        throw new Error("No counts on the phone: use 'Try a device's display' in Label check first.");
      }
      const result = JSON.parse(readFileSync(file, "utf8"));
      if (result.kind !== DISPLAY_TRY_KIND) throw new Error("That file isn't a display try's counts.");
      console.log(report(result));
      const dir = recordingsDir();
      const photos = fetchPhotos(runQuiet, phone, dir, temp);
      console.log(
        photos.onPhone === null
          ? "no photos folder was listed on the phone: none kept yet, or it couldn't be read"
          : `photos kept on the phone: ${photos.onPhone}; files new here: ${photos.fetched} (${join(dir, DISPLAY_PHOTOS_FOLDER)})`,
      );
    });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
