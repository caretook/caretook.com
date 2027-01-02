// Where scan recordings of real labels live on this Mac: one folder outside every git checkout, for its owner's
// eyes only (docs/domain/scan.md). Every script that reads or writes one asks here.

import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { PHOTO_FILE } from "../../apps/web/app/lib/scan/recording.ts";
import { MAC_SHEETS_FOLDER } from "../../apps/web/app/routes/dev/scan-check/sheet/sheetNames.ts";

/** The setting that names another folder than `~/.caretook/scan-recordings`. */
export const RECORDINGS_ENV = "CARETOOK_SCAN_RECORDINGS";

/** A recording's file name, as the phone gives it: nothing else is read, written or deleted here. */
export const isRecordingName = (name) => /^[0-9a-fA-F-]{36}\.json$/.test(name);

/** Whether a path, there or still to be made, lies inside a git checkout or a repository's own folder. */
function inCheckout(path) {
  let there = path;
  while (!existsSync(there) && dirname(there) !== there) there = dirname(there);
  const ask = (what) => {
    try {
      const out = execFileSync("git", ["-C", there, "rev-parse", what], {
        encoding: "utf8",
        stdio: "pipe",
        env: { ...process.env, LC_ALL: "C" },
      });
      return out.trim() === "true";
    } catch (error) {
      // Only git's own word for it means no repository. Any other failure (no git, a checkout it won't read)
      // leaves the question open, and an open question is no place for a real label.
      if (/not a git repository/i.test(String(error.stderr ?? ""))) return false;
      throw new Error(
        `couldn't tell whether ${path} is inside a git checkout: ${String(error.stderr || error.message).trim()}`,
        { cause: error },
      );
    }
  };
  return ask("--is-inside-work-tree") || ask("--is-inside-git-dir");
}

/** Where the folder is or would be: the setting, else the default. Makes and checks nothing. */
export const recordingsPlace = (env = process.env, home = homedir()) =>
  resolve(env[RECORDINGS_ENV]?.trim() || join(home, ".caretook", "scan-recordings"));

/**
 * The folder, made if it isn't there, with its owner's permissions only. Throws for a place inside a git
 * checkout: nothing real may end up where a commit could take it.
 */
export function recordingsDir(env = process.env, home = homedir()) {
  const dir = recordingsPlace(env, home);
  if (inCheckout(dir))
    throw new Error(
      `${dir} is inside a git checkout: recordings stay outside every one (${RECORDINGS_ENV} names another place)`,
    );
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  return dir;
}

/** The recordings in the folder, by file name. */
export const rawNames = (dir) => readdirSync(dir).filter(isRecordingName).sort();

/** A photo of a recording, beside it: the recording's own name and the photo's number. */
export const isRecordingPhoto = (name) => PHOTO_FILE.test(name);
/** The photos of the recordings in the folder, by file name. */
export const recordingPhotos = (dir) => readdirSync(dir).filter(isRecordingPhoto).sort();
/** Keeps one fetched photo of a recording. */
export function keepRecordingPhoto(dir, name, from) {
  if (!isRecordingPhoto(name)) throw new Error("not a recording's photo");
  keepIn(dir, name, from);
}

/**
 * Writes one recording into the folder, for its owner only: under another name first, so a write cut short (a
 * full disk, a kill) never leaves half a recording under a recording's name.
 */
export function writeRaw(dir, name, text) {
  if (!isRecordingName(name)) throw new Error("not a recording's file name");
  const path = join(dir, name);
  const part = join(dir, `.${name}${PART}`);
  try {
    writeFileSync(part, text, { mode: 0o600 });
    chmodSync(part, 0o600);
    renameSync(part, path);
  } catch (error) {
    // Half a recording is still a real label's words: it doesn't stay.
    rmSync(part, { force: true });
    throw error;
  }
  return path;
}

/** How a file on its way into the folder ends, until it is whole. */
const PART = ".part";
/** Where a file from the phone that can't be read as a recording is kept, as it is: the phone keeps its own. */
export const UNREADABLE_FOLDER = "unreadable";

/** The files kept because they couldn't be read as recordings, by name. */
export const unreadableNames = (dir) =>
  existsSync(join(dir, UNREADABLE_FOLDER))
    ? readdirSync(join(dir, UNREADABLE_FOLDER)).filter(isRecordingName).sort()
    : [];

/**
 * Keeps a file the phone gave that is no recording, byte for byte and for its owner only, so that nothing which
 * happens to the phone's copy can lose it. Never under a recording's place: nothing replays or trusts it.
 */
export function keepUnreadable(dir, name, from) {
  if (!isRecordingName(name)) throw new Error("not a recording's file name");
  const folder = join(dir, UNREADABLE_FOLDER);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  chmodSync(folder, 0o700);
  const part = join(folder, `.${name}${PART}`);
  try {
    copyFileSync(from, part);
    chmodSync(part, 0o600);
    renameSync(part, join(folder, name));
  } catch (error) {
    rmSync(part, { force: true });
    throw error;
  }
}

/**
 * Removes what a pull that was killed left behind: its folder for files on their way and any half-written file.
 * Each can hold a real label's words. Answers how many went.
 */
export function clearStale(dir) {
  let gone = 0;
  for (const folder of [dir, join(dir, UNREADABLE_FOLDER), join(dir, SHEETS_FOLDER)]) {
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder)) {
      if (!(name.startsWith(".pull-") || (name.startsWith(".") && name.endsWith(PART)))) continue;
      rmSync(join(folder, name), { recursive: true, force: true });
      gone++;
    }
  }
  return gone;
}

/** Where the display try's kept photos and their notes are, inside the folder: fetched from the phone, never committed. */
export const DISPLAY_PHOTOS_FOLDER = "display-photos";
/** A display photo as it was read, the whole photo it was cut from, or their note. */
export const isPhotoName = (name) => /^[0-9a-f-]{36}((\.original)?\.(jpg|json)|\.model\.json)$/.test(name);

/** What the phone's own model said of a kept photo (DisplayModel.swift): written again by each run there. */
export const isModelName = (name) => name.endsWith(".model.json");

/** The display photos and notes in the folder, by file name; none when there is no such folder. */
export const photoNames = (dir) =>
  existsSync(join(dir, DISPLAY_PHOTOS_FOLDER))
    ? readdirSync(join(dir, DISPLAY_PHOTOS_FOLDER)).filter(isPhotoName).sort()
    : [];

/** Keeps one file in a folder of the private one, byte for byte, for its owner only; whole or not at all. */
function keepIn(folder, name, from) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  chmodSync(folder, 0o700);
  const part = join(folder, `.${name}${PART}`);
  try {
    writeFileSync(part, readFileSync(from), { mode: 0o600 });
    chmodSync(part, 0o600);
    renameSync(part, join(folder, name));
  } catch (error) {
    rmSync(part, { force: true });
    throw error;
  }
}

/** Keeps one fetched display photo or note. */
export function keepPhoto(dir, name, from) {
  if (!isPhotoName(name)) throw new Error("not a display photo's file name");
  keepIn(join(dir, DISPLAY_PHOTOS_FOLDER), name, from);
}

/** Where the filled sheets' photos and their notes are, inside the folder: fetched from the phone, never committed. */
export const SHEETS_FOLDER = MAC_SHEETS_FOLDER;
/** A filled sheet's photo or its note. */
export const isSheetName = (name) => /^[0-9a-f-]{36}\.(jpg|json)$/.test(name);

/** The filled sheets' photos and notes in the folder, by file name; none when there is no such folder. */
export const sheetNames = (dir) =>
  existsSync(join(dir, SHEETS_FOLDER))
    ? readdirSync(join(dir, SHEETS_FOLDER)).filter(isSheetName).sort()
    : [];

/** Keeps one fetched photo of a filled sheet, or its note. */
export function keepSheet(dir, name, from) {
  if (!isSheetName(name)) throw new Error("not a filled sheet's file name");
  keepIn(join(dir, SHEETS_FOLDER), name, from);
}

/**
 * Runs `work` with a folder of its own for files on their way, inside the recordings folder so it has the same
 * protections, and removes it however `work` ends: done, thrown, or the process told to stop.
 */
export async function withTempDir(dir, work) {
  const temp = mkdtempSync(join(dir, ".pull-"));
  chmodSync(temp, 0o700);
  const remove = () => rmSync(temp, { recursive: true, force: true });
  const stop = (signal) => {
    remove();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    return await work(temp);
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    remove();
  }
}
