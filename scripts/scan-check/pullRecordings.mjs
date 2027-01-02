#!/usr/bin/env node
// Moves the label check's recordings from the plugged-in iPhone to this Mac's recordings folder
// (recordingsDir.mjs), and tells the phone which it has: the check app deletes those when it next opens.
//
//   pnpm scan:pull                      fetch what the phone has: a recording of a printed made-up label into
//                                       the repo's folder for the tests, every other into the recordings folder;
//                                       and the filled sheets' photos with their notes (pullSheets.mjs)
//   pnpm scan:pull --phone "<name>"     from that iPhone, when more than one is in reach
//   pnpm scan:pull --forget             delete every recording here
//   pnpm scan:pull --forget <file>      delete one
//
// A recording's photos come with it, and it is named to the phone only once each is here whole.
// It says counts only, never a word of a recording.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseRecording } from "../../apps/web/app/lib/scan/recording.ts";
import { printLabel } from "../../packages/data/src/domain/scan/printLabels.fixture.ts";
import { COMMITTED_FOLDER } from "./checkRecordings.mjs";
import {
  checkOnPhone,
  connectedPhone,
  copyFromPhone,
  copyToPhone,
  filesOnPhone,
  phoneArg,
  runQuiet,
} from "./device.mjs";
import { committedForm, madeUp } from "./madeUp.mjs";
import { fetchSheets, sheetsLines } from "./pullSheets.mjs";
import {
  clearStale,
  isRecordingName,
  keepRecordingPhoto,
  keepUnreadable,
  rawNames,
  recordingPhotos,
  recordingsDir,
  UNREADABLE_FOLDER,
  unreadableNames,
  withTempDir,
  writeRaw,
} from "./recordingsDir.mjs";

/** The recordings' folder in the check app's container (recordFiles.ts), and the list the app reads there. */
const SUPPORT = "Library/Application Support";
const PHONE_FOLDER = `${SUPPORT}/scan-recordings`;
/** Where an app from before kept them, which it moves to the other as it opens. */
const OLD_PHONE_FOLDER = "Library/Caches/scan-recordings";
const PULLED_FILE = "pulled.json";
/** Where a run's verdicts are kept, beside the recordings (replayLocal.mjs). */
export const RUNS_FOLDER = "runs";

/**
 * Where a recording of a print label goes in the repo's folder: the next free name ("Hyphen-2.json"), or null
 * when the folder has this very recording already (a pull before the phone cleared its copy).
 */
function committedPath(folder, id, text) {
  for (let n = 1; ; n++) {
    const path = join(folder, `${id}-${n}.json`);
    if (!existsSync(path)) return path;
    if (readFileSync(path, "utf8") === text) return null;
  }
}

/** Whether a folder here holds every photo a recording names, each as the phone wrote it. */
const wholePhotos = (folder, photos) =>
  photos.every(
    ({ file, sha256 }) =>
      existsSync(join(folder, file)) &&
      createHash("sha256")
        .update(readFileSync(join(folder, file)))
        .digest("hex") === sha256,
  );

/**
 * Fetches every recording the phone has. One of a printed made-up label and nothing else (`madeUp`) goes, in its
 * committed form, to `committed` (the repo's folder), and, where it says how the scan went (`mode`), whole to `dir`
 * too; every other goes to `dir` whole.
 * One that can't be read as a recording is copied as it is to the folder's `unreadable`, named in `unread`, and
 * left on the phone: never named to it, so the phone never deletes what nobody could read. One whose photos don't
 * all come whole is not kept either, and stays on the phone (`left`); where one is gone from the phone it never
 * will be, so its text is copied to `unreadable` as it is (`gone`). The filled sheets come
 * too, whether or not there is a recording (`sheets`, their own counts). Answers the counts. `wanted`: the iPhone
 * meant, by name or id (`connectedPhone`).
 */
export async function pull(run, dir, committed, wanted = null) {
  const phone = connectedPhone(run, wanted);
  // No app, or no folder yet, is none. A phone that doesn't answer throws: never read as none.
  const installed = checkOnPhone(run, phone);
  const inFolder = (folder) => filesOnPhone(run, phone, folder) ?? [];
  // A phone where nothing was ever kept may not have the support folder either.
  const supported = installed && filesOnPhone(run, phone, SUPPORT) !== null;
  const folders = [
    { folder: OLD_PHONE_FOLDER, listed: installed ? inFolder(OLD_PHONE_FOLDER) : [] },
    { folder: PHONE_FOLDER, listed: supported ? inFolder(PHONE_FOLDER) : [] },
  ].filter(({ listed }) => listed.some(isRecordingName));
  const onPhone = folders.flatMap(({ listed }) => listed.filter(isRecordingName)).length;
  const counts = {
    onPhone,
    written: 0,
    printed: 0,
    already: 0,
    unreadable: 0,
    unread: [],
    left: [],
    gone: [],
    photos: 0,
  };
  // What a pull that was killed left: each piece can hold a label's words.
  clearStale(dir);
  counts.sheets = installed
    ? await withTempDir(dir, (temp) => fetchSheets(run, phone, dir, temp))
    : { onPhone: 0, fetched: 0, left: [] };
  for (const from of folders)
    await withTempDir(dir, (temp) => fetchFolder({ run, phone, dir, committed, temp, counts, ...from }));
  return counts;
}

/** Fetches what one folder of the phone holds, adding to `counts`, and names there what is safely here. */
function fetchFolder({ run, phone, dir, committed, temp, counts, folder, listed }) {
  const here = [];
  for (const name of listed.filter(isRecordingName)) {
    copyFromPhone(run, phone, `${folder}/${name}`, join(temp, name));
    const text = readFileSync(join(temp, name), "utf8");
    const parsed = parseRecording(text);
    if ("error" in parsed) {
      keepUnreadable(dir, name, join(temp, name));
      counts.unreadable++;
      counts.unread.push(name);
      continue;
    }
    // The photos first: a recording is here once its own file is.
    const { photos = [] } = parsed.recording;
    if (!wholePhotos(dir, photos)) {
      if (!photos.every(({ file }) => listed.includes(file))) {
        keepUnreadable(dir, name, join(temp, name));
        counts.gone.push(name);
        continue;
      }
      for (const { file } of photos) copyFromPhone(run, phone, `${folder}/${file}`, join(temp, file));
      if (!wholePhotos(temp, photos)) {
        counts.left.push(name);
        continue;
      }
      for (const { file } of photos) keepRecordingPhoto(dir, file, join(temp, file));
      counts.photos += photos.length;
    }
    const form = committedForm(parsed.recording);
    // Here already only when it is the same, whole: a name alone could be a copy cut short, and the phone
    // deletes what this pull names.
    if (existsSync(join(dir, name)) && readFileSync(join(dir, name), "utf8") === text) counts.already++;
    else if (!existsSync(join(dir, name)) && madeUp(form).ok) {
      mkdirSync(committed, { recursive: true });
      const path = committedPath(committed, printLabel(form.code).id, JSON.stringify(form));
      if (path) writeFileSync(path, JSON.stringify(form));
      if (path) counts.printed++;
      // The committed form leaves out how the scan went, which only the label check's own scans tell: those are
      // kept whole too, and counted there, as any other.
      if (parsed.recording.mode) {
        writeRaw(dir, name, text);
        counts.written++;
      } else if (!path) counts.already++;
    } else {
      writeRaw(dir, name, text);
      counts.written++;
    }
    here.push(name);
  }
  // Only what is safely here: the phone deletes what this names.
  writeFileSync(join(temp, PULLED_FILE), JSON.stringify(here));
  copyToPhone(run, phone, join(temp, PULLED_FILE), `${folder}/${PULLED_FILE}`);
}

/** Deletes one recording here, or all of them and the runs kept of them. Answers how many went. */
export function forget(dir, name) {
  const unread = unreadableNames(dir);
  if (name !== undefined && !rawNames(dir).includes(name) && !unread.includes(name))
    throw new Error("no such recording here");
  const going = name === undefined ? rawNames(dir) : rawNames(dir).filter((one) => one === name);
  const goingUnread = name === undefined ? unread : unread.filter((one) => one === name);
  for (const one of recordingPhotos(dir))
    if (name === undefined || one.startsWith(name.slice(0, 36))) rmSync(join(dir, one));
  for (const one of going) rmSync(join(dir, one));
  for (const one of goingUnread) rmSync(join(dir, UNREADABLE_FOLDER, one));
  if (name === undefined) {
    rmSync(join(dir, RUNS_FOLDER), { recursive: true, force: true });
    rmSync(join(dir, UNREADABLE_FOLDER), { recursive: true, force: true });
    // And what a killed pull left half-done.
    clearStale(dir);
  }
  return going.length + goingUnread.length;
}

/** What a pull says of the files it couldn't read: where each is now, by name, never a word of one. */
export const unreadLine = (dir, unread) =>
  `${unread.length} on the phone couldn't be read as a recording: ${unread.join(", ")}. Each stays on the phone, and a copy as it is lies in ${join(dir, UNREADABLE_FOLDER)}.`;

/** What a pull says of the recordings whose photos didn't come whole, by name. */
export const leftLine = (left) =>
  `${left.length} stayed on the phone, with a photo that didn't come whole: ${left.join(", ")}. Run scan:pull again.`;
/** What a pull says of the recordings with a photo that is gone from the phone, by name. */
export const goneLine = (dir, gone) =>
  `${gone.length} on the phone lost a photo there, which no pull can bring: ${gone.join(", ")}. Each stays on the phone, and a copy of it without its photos lies in ${join(dir, UNREADABLE_FOLDER)}.`;

const many = (count) => `${count} recording${count === 1 ? "" : "s"}`;

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export async function main(
  argv,
  { run = runQuiet, env = process.env, say = console.log, committed = join(ROOT, COMMITTED_FOLDER) } = {},
) {
  const dir = recordingsDir(env);
  if (argv[0] === "--forget") {
    say(`Deleted ${many(forget(dir, argv[1]))} from ${dir}.`);
    return;
  }
  const { wanted, args } = phoneArg(argv);
  if (args.length) throw new Error('usage: scan:pull [--phone "<name>"] | --forget [<file>]');
  const { onPhone, written, printed, already, unread, left, gone, photos, sheets } = await pull(
    run,
    dir,
    committed,
    wanted,
  );
  for (const line of sheetsLines(dir, sheets)) say(line);
  if (!onPhone) {
    say(
      sheets.onPhone
        ? "No recordings on the phone."
        : "No recordings on the phone (or Label check isn't on it: pnpm scan:install).",
    );
    return;
  }
  const withPhotos = photos ? ` with ${photos} photo${photos === 1 ? "" : "s"}` : "";
  say(
    `Fetched ${many(written)}${withPhotos} into ${dir}${already ? `; ${already} more were here already` : ""}.`,
  );
  if (printed)
    say(
      `${many(printed)} of printed made-up labels went to ${committed}: pnpm scan:accept, then commit them.`,
    );
  if (unread.length) say(unreadLine(dir, unread));
  if (left.length) say(leftLine(left));
  if (gone.length) say(goneLine(dir, gone));
  say(`${rawNames(dir).length} here in all. Now open Label check on the phone once: that clears its copies.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
