#!/usr/bin/env node
// Builds the label check, starts it in the simulator and puts it on the plugged-in iPhone (ops/native-apps.md).
//
//   pnpm scan:install [--phone "<name>"]   which iPhone, when more than one is in reach

import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { deviceReader, NO_DEVICE_READER, xcodeMajor } from "../build/native.mjs";
import { COMMITTED_FOLDER } from "./checkRecordings.mjs";
import { connectedPhone, installCheck, phoneArg, runQuiet } from "./device.mjs";
import { goneLine, leftLine, pull, unreadLine } from "./pullRecordings.mjs";
import { sheetsLines } from "./pullSheets.mjs";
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
    const { wanted, args } = phoneArg(process.argv.slice(2));
    if (args.length) throw new Error('usage: scan:install [--phone "<name>"]');
    const phone = connectedPhone(runQuiet, wanted);
    const env = { ...process.env, VITE_SCAN_BUILD: process.env.VITE_SCAN_BUILD || buildName() };
    const built = spawnSync("node", [`${ROOT}scripts/build/native.mjs`, "ios", "--label-check"], {
      cwd: ROOT,
      env,
      stdio: "inherit",
    });
    if (built.status !== 0) process.exit(built.status ?? 1);
    // First whatever was recorded since the last pull, unread: an install must never be what loses one.
    // A file that didn't copy throws and stops this. One that copied and can't be read is kept here as it is and
    // named, so the install loses nothing and one bad file can't block every later install.
    const dir = recordingsDir();
    const kept = await pull(runQuiet, dir, join(ROOT, COMMITTED_FOLDER), phone.id);
    if (kept.unread.length) console.log(unreadLine(dir, kept.unread));
    if (kept.left.length) console.log(leftLine(kept.left));
    if (kept.gone.length) console.log(goneLine(dir, kept.gone));
    for (const line of sheetsLines(dir, kept.sheets)) console.log(line);
    if (kept.onPhone)
      console.log(
        `Fetched first: ${kept.onPhone - kept.already - kept.unreadable - kept.left.length - kept.gone.length} new, ${kept.already} here already.`,
      );
    installCheck(runQuiet, phone, APP);
    console.log(`Label check ${env.VITE_SCAN_BUILD} is on the phone.`);
    if (deviceReader({ platform: "ios", labelCheck: true }, xcodeMajor()).lacks)
      console.log(NO_DEVICE_READER);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
