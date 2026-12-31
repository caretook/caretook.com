// Fetches the filled sheets' scans from the label check on the phone (routes/dev/scan-check/sheet/): each is a photo
// and its note, kept here beside the recordings, for this Mac's owner only. Part of the pull (pullRecordings.mjs).

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  PHONE_SHEETS_FOLDER,
  SHEETS_PULLED_FILE,
} from "../../apps/web/app/routes/dev/scan-check/sheet/sheetNames.ts";
import { parseNote } from "../../apps/web/app/routes/dev/scan-check/sheet/sheetNote.ts";
import { copyFromPhone, copyToPhone, filesOnPhone } from "./device.mjs";
import { isSheetName, keepSheet, SHEETS_FOLDER } from "./recordingsDir.mjs";

/** Not the cache, which the phone may empty: the app's own support folder, kept out of its backups. */
const SUPPORT = "Library/Application Support";
const PHONE_FOLDER = `${SUPPORT}/${PHONE_SHEETS_FOLDER}`;

/** Whether a photo is the one its note was written for, to the last byte: `{ok}`, or `{why}` not. */
function whole(photo, note) {
  if (!existsSync(photo) || !existsSync(note)) return { why: "not here" };
  const read = parseNote(readFileSync(note, "utf8"));
  if ("error" in read) return { why: `its note is ${read.error}` };
  const sum = createHash("sha256").update(readFileSync(photo)).digest("hex");
  return sum === read.note.photo.sha256 ? { ok: true } : { why: "its photo didn't come whole" };
}

/**
 * Copies each scan this Mac doesn't have whole, then names to the phone all it has, which the app deletes when it
 * next opens. One whose photo doesn't match its note, or whose note can't be read, is not kept or named: it stays
 * on the phone, in `left` with why.
 */
export function fetchSheets(run, phone, dir, temp) {
  // A phone where nothing was ever kept may not have the support folder either.
  const there = filesOnPhone(run, phone, SUPPORT) !== null;
  const listed = ((there && filesOnPhone(run, phone, PHONE_FOLDER)) || []).filter(isSheetName);
  const ids = [...new Set(listed.map((name) => name.slice(0, 36)))].sort();
  const have = [];
  const left = [];
  let fetched = 0;
  for (const id of ids) {
    const [photo, note] = [`${id}.jpg`, `${id}.json`];
    const kept = (name) => join(dir, SHEETS_FOLDER, name);
    if (!whole(kept(photo), kept(note)).ok) {
      if (!listed.includes(photo) || !listed.includes(note)) {
        left.push({ id, why: listed.includes(photo) ? "it has no note" : "it has no photo" });
        continue;
      }
      for (const name of [note, photo])
        copyFromPhone(run, phone, `${PHONE_FOLDER}/${name}`, join(temp, name));
      const came = whole(join(temp, photo), join(temp, note));
      if (!came.ok) {
        left.push({ id, why: came.why });
        continue;
      }
      // The note last: a scan is here once its note is.
      for (const name of [photo, note]) keepSheet(dir, name, join(temp, name));
      fetched += 1;
    }
    have.push(id);
  }
  if (have.length) {
    // Only what is safely here: the phone deletes what this names.
    const list = join(temp, SHEETS_PULLED_FILE);
    writeFileSync(list, JSON.stringify(have));
    copyToPhone(run, phone, list, `${PHONE_FOLDER}/${SHEETS_PULLED_FILE}`);
  }
  return { onPhone: ids.length, fetched, left };
}

/** What a pull says of the sheets: counts, and each one left behind by its id; never a word of one. */
export function sheetsLines(dir, { onPhone, fetched, left }) {
  if (!onPhone) return [];
  const already = onPhone - fetched - left.length;
  return [
    `Fetched ${fetched} ${fetched === 1 ? "sheet scan" : "sheet scans"} into ${join(dir, SHEETS_FOLDER)}` +
      `${already ? `; ${already} more were here already` : ""}. pnpm scan:sheets reads and scores them.`,
    ...(onPhone > left.length ? ["Open Label check once now: it clears the sheet scans that are here."] : []),
    ...left.map(({ id, why }) => `Sheet scan ${id} stays on the phone: ${why}.`),
  ];
}
