// Where scan recordings of real labels live on this Mac: one folder outside every git checkout, for its owner's
// eyes only (docs/domain/scan.md). Every script that reads or writes one asks here.

import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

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

/**
 * Writes one recording into the folder, for its owner only: under another name first, so a write cut short (a
 * full disk, a kill) never leaves half a recording under a recording's name.
 */
export function writeRaw(dir, name, text) {
  if (!isRecordingName(name)) throw new Error("not a recording's file name");
  const path = join(dir, name);
  const part = join(dir, `.${name}.part`);
  writeFileSync(part, text, { mode: 0o600 });
  chmodSync(part, 0o600);
  renameSync(part, path);
  return path;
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
