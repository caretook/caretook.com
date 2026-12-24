#!/usr/bin/env node
// Moves the label check's recordings from the plugged-in iPhone to this Mac's recordings folder
// (recordingsDir.mjs), and tells the phone which it has: the check app deletes those when it next opens.
//
//   pnpm scan:pull                      fetch what the phone has
//   pnpm scan:pull --forget             delete every recording here
//   pnpm scan:pull --forget <file>      delete one
//
// It says counts only, never a word of a recording.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseRecording } from "../../apps/web/app/lib/scan/recording.ts";
import { connectedPhone, copyFromPhone, copyToPhone, filesOnPhone, runQuiet } from "./device.mjs";
import { isRecordingName, rawNames, recordingsDir, withTempDir, writeRaw } from "./recordingsDir.mjs";

/** The recordings' folder in the check app's container (recordFiles.ts), and the list the app reads there. */
const PHONE_FOLDER = "Library/Caches/scan-recordings";
const PULLED_FILE = "pulled.json";
/** Where a run's verdicts are kept, beside the recordings (replayLocal.mjs). */
export const RUNS_FOLDER = "runs";

/** Fetches every recording the phone has. Answers the counts. */
export async function pull(run, dir) {
  const phone = connectedPhone(run);
  const onPhone = (filesOnPhone(run, phone, PHONE_FOLDER) ?? []).filter(isRecordingName);
  const counts = { onPhone: onPhone.length, written: 0, already: 0, unreadable: 0 };
  if (!onPhone.length) return counts;
  await withTempDir(dir, (temp) => {
    const here = [];
    for (const name of onPhone) {
      copyFromPhone(run, phone, `${PHONE_FOLDER}/${name}`, join(temp, name));
      const text = readFileSync(join(temp, name), "utf8");
      if ("error" in parseRecording(text)) {
        counts.unreadable++;
        continue;
      }
      if (existsSync(join(dir, name))) counts.already++;
      else {
        writeRaw(dir, name, text);
        counts.written++;
      }
      here.push(name);
    }
    // Only what is safely here: the phone deletes what this names.
    writeFileSync(join(temp, PULLED_FILE), JSON.stringify(here));
    copyToPhone(run, phone, join(temp, PULLED_FILE), `${PHONE_FOLDER}/${PULLED_FILE}`);
  });
  return counts;
}

/** Deletes one recording here, or all of them and the runs kept of them. Answers how many went. */
export function forget(dir, name) {
  if (name !== undefined && !rawNames(dir).includes(name)) throw new Error("no such recording here");
  const going = name === undefined ? rawNames(dir) : [name];
  for (const one of going) rmSync(join(dir, one));
  if (name === undefined) rmSync(join(dir, RUNS_FOLDER), { recursive: true, force: true });
  return going.length;
}

const many = (count) => `${count} recording${count === 1 ? "" : "s"}`;

export async function main(argv, { run = runQuiet, env = process.env, say = console.log } = {}) {
  const dir = recordingsDir(env);
  if (argv[0] === "--forget") {
    say(`Deleted ${many(forget(dir, argv[1]))} from ${dir}.`);
    return;
  }
  if (argv.length) throw new Error("usage: scan:pull [--forget [<file>]]");
  const { onPhone, written, already, unreadable } = await pull(run, dir);
  if (!onPhone) {
    say("No recordings on the phone (or Label check isn't on it: pnpm scan:install).");
    return;
  }
  say(`Fetched ${many(written)} into ${dir}${already ? `; ${already} more were here already` : ""}.`);
  if (unreadable) say(`${unreadable} on the phone couldn't be read as a recording and stayed there.`);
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
