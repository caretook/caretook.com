// Which diffs leave our slow tooling tests out of CI's unit shards (tooling-diff.mjs): app
// code does, tooling and everything in doubt doesn't, and no test is left out by a change to
// a file it reaches.
import { existsSync, readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  MAX_COMPARED,
  SLOW_TOOLING,
  changedSinceDev,
  planSkip,
  skippedTooling,
  toolingToSkip,
} from "./tooling-diff.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const ALL = SLOW_TOOLING.map((t) => t.file);
const APP = "apps/web/app/routes/app/groups/today.tsx";

describe("a diff's slow tooling tests", () => {
  it.each([
    [[APP]],
    [["apps/web/app/components/x.browser.test.tsx", "packages/api/src/router.ts"]],
    [["packages/data/src/services/x.int.test.ts", "docs/domain/timeline.md"]],
  ])("are all left out for app code: %j", (files) => {
    expect(toolingToSkip(files)).toEqual(ALL);
  });

  it.each([
    "scripts/project/stack.sh",
    "scripts/ci/tiers.json",
    ".githooks/pre-commit",
    ".github/workflows/deploy.yml",
    "risa.json",
    "package.json",
    "apps/web/package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "vitest.config.ts",
    "eslint.config.js",
    "apps/web/vite.config.ts",
    "packages/data/tsconfig.json",
    "docs/agents/loop.md",
    "AGENTS.md",
    "docker-compose.yml",
    "a-new-folder/x.ts",
  ])("all run for %s, alone or beside app code", (file) => {
    expect(toolingToSkip([file])).toEqual([]);
    expect(toolingToSkip([APP, file])).toEqual([]);
  });

  it("all run when the diff is empty or unknown", () => {
    expect(toolingToSkip([])).toEqual([]);
    expect(toolingToSkip(null)).toEqual([]);
  });

  it("run, one by one, for the app code each reads", () => {
    expect(toolingToSkip(["packages/data/src/domain/scan/scanText.ts"])).not.toContain("hooks.test.mjs");
    expect(toolingToSkip(["packages/data/scripts/powersync.ts"])).not.toContain("project/stack.test.mjs");
    expect(toolingToSkip(["powersync/sync-config.yaml"])).not.toContain("project/stack.test.mjs");
  });

  // A module one of them comes to import must be tooling, or in its `reads`.
  it.each(SLOW_TOOLING)("never leave out $file for a file it imports or runs", ({ file }) => {
    // What a test spawns rather than imports.
    const spawned = {
      "hooks.test.mjs": ["scripts/scan-check/checkRecordings.mjs", "scripts/scan-check/checkLeak.mjs"],
      "project/stack.test.mjs": ["packages/data/scripts/powersync.ts"],
    }[file];
    const reached = importsOf([`scripts/${file}`, ...(spawned ?? [])]);
    expect(reached.filter((f) => toolingToSkip([f]).includes(file))).toEqual([]);
  });
});

/** Every file in the repo the given ones reach by import, themselves included. */
function importsOf(/** @type {string[]} */ from) {
  const isFile = (/** @type {string} */ p) => existsSync(ROOT + p) && statSync(ROOT + p).isFile();
  /** @type {Set<string>} */ const seen = new Set();
  const queue = [...from];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec = ""] of readFileSync(ROOT + file, "utf8").matchAll(
      /(?:\bfrom|\bimport)\s*\(?\s*["']([^"'\n]+)["']/g,
    )) {
      let path = spec.startsWith(".") ? posix.join(posix.dirname(file), spec) : null;
      const [, name, entry] = /^@caretook\/([^/]+)(\/.+)?$/.exec(spec) ?? [];
      if (name && isFile(`packages/${name}/package.json`)) {
        const { exports } = JSON.parse(readFileSync(`${ROOT}packages/${name}/package.json`, "utf8"));
        const target = exports?.[`.${entry ?? ""}`];
        if (typeof target === "string") path = posix.join("packages", name, target);
      }
      const hit = path && [path, `${path}.ts`, `${path}.tsx`, `${path}.mjs`, `${path}/index.ts`].find(isFile);
      if (hit) queue.push(hit);
    }
  }
  return [...seen];
}

describe("the plan job's line", () => {
  const files = async () => [APP];

  it("leaves them out for an app diff, never on the way to a release", async () => {
    for (const tier of ["unit", "components", "full"])
      expect((await planSkip(`ci/${tier}/x`, files)).skip, tier).toEqual(ALL);
    for (const ref of ["ci/candidate/x", "ci/release/x", "dev"])
      expect((await planSkip(ref, files)).skip, ref).toEqual([]);
    expect((await planSkip("ci/full/dev", async () => [])).skip).toEqual([]);
  });

  const answer = (/** @type {object} */ body, ok = true) =>
    /** @type {any} */ (async () => ({ ok, json: async () => body }));
  const at = { repository: "o/r", sha: "abc" };

  it("reads both sides of a move from GitHub's compare", async () => {
    const moved = { filename: APP, previous_filename: "scripts/x.mjs" };
    expect(await changedSinceDev(at, answer({ files: [moved] }))).toEqual([APP, "scripts/x.mjs"]);
  });

  it("knows no diff when GitHub refuses, fails or may have cut the list", async () => {
    const many = Array.from({ length: MAX_COMPARED }, (_, i) => ({ filename: `apps/web/app/${i}.ts` }));
    const fails = /** @type {any} */ (async () => Promise.reject(new Error("offline")));
    for (const fetchFn of [answer({}, false), answer({}), answer({ files: many }), fails])
      expect(await changedSinceDev(at, fetchFn)).toBeNull();
    expect(await changedSinceDev({ sha: "abc" }, answer({ files: [] }))).toBeNull();
  });
});

describe("the tests a unit shard leaves out", () => {
  it("are the ones the plan named, and none outside CI", () => {
    expect(skippedTooling({ CARETOOK_CI_SKIP_TOOLING: ALL.slice(0, 2).join(",") })).toEqual(ALL.slice(0, 2));
    expect(skippedTooling({})).toEqual([]);
    expect(() => skippedTooling({ CARETOOK_CI_SKIP_TOOLING: "ci/tiers.test.mjs" })).toThrow(/isn't one of/);
  });

  it("are real tooling tests", () => {
    for (const f of ALL) expect(existsSync(`${ROOT}scripts/${f}`), f).toBe(true);
  });
});
