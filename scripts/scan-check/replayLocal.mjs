#!/usr/bin/env node
// Runs the recordings kept on this Mac through the reading as it is in this checkout, and prints each field's
// verdict (docs/domain/scan.md). Never part of a check: only this command gives the test its folder.
//
//   pnpm scan:replay                    the table, the counts, and each wrong field by name
//   pnpm scan:replay --show             the values too
//   pnpm scan:replay --strict           fail on a wrong value the scan didn't mark, or a changed one
//   pnpm scan:replay --save <name>      keep this run's verdicts (never a value) beside the recordings
//   pnpm scan:replay --against <name>   compare with a kept run: two commits, each run in its own checkout

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { recordingsDir } from "./recordingsDir.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TEST = "apps/web/app/routes/dev/scan-check/replayLocal.test.ts";

/** The test's environment for a command line. Throws a usage line on anything else. */
export function replayEnv(argv, env = process.env) {
  const set = { SCAN_RECORDINGS_DIR: recordingsDir(env) };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--show") set.SCAN_REPLAY_SHOW = "1";
    else if (flag === "--strict") set.SCAN_REPLAY_STRICT = "1";
    else if ((flag === "--save" || flag === "--against") && /^[\w.-]+$/.test(argv[i + 1] ?? ""))
      set[flag === "--save" ? "SCAN_REPLAY_SAVE" : "SCAN_REPLAY_AGAINST"] = argv[++i];
    else throw new Error("usage: scan:replay [--show] [--strict] [--save <name>] [--against <name>]");
  }
  return set;
}

/** Runs the replay; answers its exit code. */
export function main(argv, { run = spawnSync, env = process.env } = {}) {
  const { status } = run("pnpm", ["exec", "vitest", "run", "--project", "web:unit", TEST], {
    cwd: ROOT,
    env: { ...env, ...replayEnv(argv, env) },
    stdio: "inherit",
  });
  return status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exit(64);
  }
}
