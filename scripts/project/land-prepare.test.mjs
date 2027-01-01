// The landing's prepare hook: which branches it builds the web bundle for, and checks the frozen export lists for.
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
/** Stands in for a command the hook runs: it says what it was given and exits with `status`. */
const stub = (name, status) => {
  const bin = join(dir, ".bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, name), `#!/usr/bin/env bash\necho "${name} $*"\nexit ${status}\n`);
  chmodSync(join(bin, name), 0o755);
};
const run = () =>
  spawnSync("bash", [SCRIPT, dir, "dev"], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${join(dir, ".bin")}:${process.env.PATH}` },
  });

it("checks the bundle budget for a change to what the bundle is built from, failing as the budget does, and for no other", () => {
  // A budget that is over: only a run that reaches it fails.
  stub("risa", 1);
  stub("pnpm", 0);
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

it("checks the frozen export lists first for a change to the domain or the schema, and for no other", () => {
  stub("risa", 0);
  stub("pnpm", 1);
  git("init", "-q", "-b", "dev");
  commit("README.md");
  git("checkout", "-q", "-b", "prd/x");
  commit("packages/data/src/services/a.ts");
  expect(run().status).toBe(0);
  for (const file of ["packages/data/src/domain/todos/a.ts", "packages/data/src/db/schema/todos/a.ts"]) {
    git("checkout", "-q", "-b", `prd/${file.length}`, "prd/x");
    commit(file);
    const stale = run();
    expect(stale.status, file).toBe(1);
    expect(stale.stdout).toContain("domain.test.ts");
    expect(stale.stdout).toContain("schemaExports.test.ts");
    expect(stale.stdout).not.toContain("check.mjs");
  }
});
