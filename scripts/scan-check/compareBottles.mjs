#!/usr/bin/env node
// Reads some 90,000 made-up bottle labels, each with known refills, quantity and fill date, by this checkout's rules
// and by another commit's, and fails where these are wrong with no "?" and the other's aren't. About a minute, one
// look at each label. Run it before a change to the bottle's rules lands; never part of a check.
//
//   pnpm scan:compare            against dev
//   pnpm scan:compare <commit>   against another commit

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const RULES = "packages/data/src/domain";
const TEST = `${RULES}/scan/compareBottles.test.ts`;

/** Runs the comparison; answers its exit code. */
export function main([base = "dev", ...rest], { run = spawnSync, env = process.env } = {}) {
  if (rest.length || !/^\w[\w./-]*$/.test(base)) throw new Error("usage: scan:compare [<commit>]");
  const dir = mkdtempSync(path.join(tmpdir(), "scan-compare-"));
  try {
    const tar = path.join(dir, "rules.tar");
    for (const [command, args] of [
      ["git", ["archive", "-o", tar, base, RULES]],
      ["tar", ["-xf", tar, "-C", dir]],
    ])
      if (run(command, args, { cwd: ROOT, stdio: "inherit" }).status !== 0) return 1;
    const { status } = run(
      "pnpm",
      ["exec", "vitest", "run", "--silent=false", "--project", "data:unit", TEST],
      {
        cwd: ROOT,
        env: { ...env, SCAN_COMPARE_DIR: path.join(dir, RULES) },
        stdio: "inherit",
      },
    );
    return status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
