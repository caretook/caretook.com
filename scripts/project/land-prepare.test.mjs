// The landing's prepare hook: which branches it builds the web bundle for.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./land-prepare.sh", import.meta.url));
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "land-prepare-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("checks the bundle budget for a change to what the bundle is built from, failing as the budget does, and for no other", () => {
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { stdio: "ignore" });
  const commit = (file) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), "x\n");
    git("add", "-A");
    git(
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "commit",
      "-q",
      "--no-verify",
      "--no-gpg-sign",
      "-m",
      file,
    );
  };
  // A budget that is over: only a run that reaches it fails.
  const bin = join(dir, ".bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "risa"), '#!/usr/bin/env bash\necho "ran $*"\nexit 1\n');
  chmodSync(join(bin, "risa"), 0o755);
  const run = () =>
    spawnSync("bash", [SCRIPT, dir, "dev"], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
  git("init", "-q", "-b", "dev");
  commit("README.md");
  git("checkout", "-q", "-b", "prd/x");
  for (const file of [
    "docs/a.md",
    "scripts/a.mjs",
    "apps/web/app/a.browser.test.tsx",
    "packages/data/test/a.ts",
  ])
    commit(file);
  expect(run().status).toBe(0);
  // The app's code, and how its build cuts it into chunks.
  for (const file of ["packages/data/src/domain/a.ts", "scripts/build/chunks.mjs"]) {
    git("checkout", "-q", "-b", `prd/${file.length}`, "prd/x");
    commit(file);
    const over = run();
    expect(over.status, file).toBe(1);
    expect(over.stdout).toContain("scripts/build/check.mjs");
  }
});
