#!/usr/bin/env node
// Builds the label check and puts it on the plugged-in iPhone (ops/native-apps.md).
//
//   pnpm scan:install

import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { COMMITTED_FOLDER } from "./checkRecordings.mjs";
import { connectedPhone, installCheck, runQuiet } from "./device.mjs";
import { pull } from "./pullRecordings.mjs";
import { recordingsDir } from "./recordingsDir.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
/** Where scripts/build/native.mjs leaves the check app. */
const APP = `${ROOT}apps/web/build/label-check/Build/Products/Debug-iphoneos/App.app`;

/** The commit a build is of, for the app to say and a recording to keep: marked when the folder holds more. */
export function buildName(cwd = ROOT) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  return git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain") ? "+" : "");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    // Before the build, which takes minutes: is there a phone to put it on?
    const phone = connectedPhone(runQuiet);
    const env = { ...process.env, VITE_SCAN_BUILD: process.env.VITE_SCAN_BUILD || buildName() };
    const built = spawnSync("node", [`${ROOT}scripts/build/native.mjs`, "ios", "--label-check"], {
      cwd: ROOT,
      env,
      stdio: "inherit",
    });
    if (built.status !== 0) process.exit(built.status ?? 1);
    // First whatever was recorded since the last pull, unread: an install must never be what loses one.
    const kept = await pull(runQuiet, recordingsDir(), join(ROOT, COMMITTED_FOLDER));
    if (kept.unreadable)
      throw new Error(
        `${kept.unreadable} recordings on the phone didn't copy whole: not installing over them`,
      );
    if (kept.onPhone)
      console.log(`Fetched first: ${kept.written + kept.printed} new, ${kept.already} here already.`);
    installCheck(runQuiet, phone, APP);
    console.log(`Label check ${env.VITE_SCAN_BUILD} is on the phone.`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
