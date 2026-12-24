#!/usr/bin/env node
// Keeps scan recordings out of the repo (docs/domain/scan.md): a recording made in the label check's Record mode
// can hold a real label's words. The pre-commit hook runs this over what is staged, and a tooling test over every
// tracked file.
//
//   node scripts/scan-check/checkRecordings.mjs --staged | --all
//
// It names a refused file and never says its text.

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseRecording } from "../../apps/web/app/lib/scan/recording.ts";
import { madeUp } from "./madeUp.mjs";

/** What every recording says it is (apps/web/app/lib/scan/recording.ts). */
export const RECORDING_KIND = "caretook-scan-recording";

const holdsRecording = (value) =>
  Array.isArray(value)
    ? value.some(holdsRecording)
    : value !== null &&
      typeof value === "object" &&
      (value.kind === RECORDING_KIND || Object.values(value).some(holdsRecording));

/** Whether a file's text is a recording, or JSON with one anywhere in it: whatever the file is called. */
export function isRecording(text) {
  if (!text.includes(RECORDING_KIND)) return false;
  try {
    return holdsRecording(JSON.parse(text));
  } catch {
    return false;
  }
}

/** The one folder a recording may be committed in: those of our printed made-up labels, which the checks replay. */
export const COMMITTED_FOLDER = "apps/web/test/scan-recordings/";

/** Whether this recording may be in the repo at this path: only one of a printed made-up label, in that folder. */
export const allowed = (recording, path) =>
  path.startsWith(COMMITTED_FOLDER) &&
  !("error" in parseRecording(JSON.stringify(recording))) &&
  madeUp(recording).ok;

const git = (cwd, args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] });
const names = (out) => out.split("\0").filter(Boolean);

/** The files in `cwd`'s index, staged ones only or all of them, that hold a recording which may not be there. */
export function refusedFiles(cwd, which) {
  const wanted =
    which === "staged"
      ? new Set(names(git(cwd, ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"])))
      : null;
  if (wanted?.size === 0) return [];
  let saying;
  try {
    // The index, not the folder: what a commit would hold. Only files that say the kind are opened.
    saying = names(git(cwd, ["grep", "--cached", "-l", "-z", "-a", "-F", RECORDING_KIND]));
  } catch (error) {
    // git grep answers 1 when nothing matches.
    if (error.status !== 1) throw error;
    saying = [];
  }
  return saying
    .filter((path) => !wanted || wanted.has(path))
    .filter((path) => {
      const text = git(cwd, ["show", `:${path}`]);
      return isRecording(text) && !allowed(JSON.parse(text), path);
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const which = { "--staged": "staged", "--all": "all" }[process.argv[2]];
  if (!which) {
    console.error("usage: checkRecordings.mjs --staged | --all");
    process.exit(64);
  }
  const refused = refusedFiles(process.cwd(), which);
  for (const path of refused)
    console.error(`caretook hooks: refused: ${path} is a scan recording that may not be committed`);
  if (refused.length) {
    console.error(
      `  Only a recording of a printed made-up label, in ${COMMITTED_FOLDER}, may be (pnpm scan:pull sorts them): docs/domain/scan.md.`,
    );
    process.exit(1);
  }
}
