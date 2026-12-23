import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, expect, it } from "vitest";
import {
  CROSSINGS_PATH,
  entriesOf,
  grownCrossings,
  loadCrossings,
  moveCrossings,
  platformBoundary,
  pruneCrossings,
} from "./platform-boundary.mjs";
import { sideOf } from "./platform-map.mjs";

// `caretook/platform-boundary` (platform-boundary.mjs), type-aware, on the small project in
// fixtures/platform-boundary/ (two made-up products, `one` and `two`; each case's code stands in
// for a side's file.ts), then the list's own functions, then the real list.

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const FIXTURES = resolve(HERE, "fixtures/platform-boundary");
const SRC = "packages/kit/src";
const BOAT = `${SRC}/one/boat.ts`;
const INDEX = `${SRC}/assembly/index.ts`;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2024,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: FIXTURES },
  },
});

/** The rule on the fixture, whose sides are its folders. */
const rule = (/** @type {import("./platform-boundary.mjs").Crossings} */ crossings = {}) =>
  platformBoundary({
    sideOf: (path) => path.split("/")[3] ?? "none",
    repoPath: (filename) => relative(FIXTURES, filename).replaceAll("\\", "/"),
    crossings,
  });

const on = (/** @type {string} */ side, /** @type {string} */ code) => ({
  code,
  filename: resolve(FIXTURES, SRC, side, "file.ts"),
});
const refused = (
  /** @type {string} */ side,
  /** @type {string} */ code,
  /** @type {[to: string, name: string][]} */ ...crossings
) => ({
  ...on(side, code),
  name: `${side}: ${code}`,
  errors: crossings.map(([to, name]) => ({
    message: new RegExp(`\`${name.replace("*", "\\*")}\` from ${to} `),
  })),
});

tester.run("platform-boundary: who may import whom", rule(), {
  valid: [
    on("one", 'import { person } from "../platform/person";\nimport { today } from "../shared/dates";'),
    on("platform", 'import { today } from "../shared/dates";'),
    on("platform", 'import { all, person, today } from "../assembly/index";'),
    on("shared", 'import { all, today } from "../assembly/index";'),
    on("one", 'import { boat, person } from "../assembly/index";'),
    on(
      "assembly",
      'import { boat } from "../one/boat";\nimport { kite } from "../two/kite";\nimport { person } from "../platform/person";',
    ),
    // An index file taken whole that hands on only what the importer may use.
    on("platform", 'import * as plain from "../assembly/plain";'),
    // Outside the repo's source, or not resolved.
    on("platform", 'import ts from "typescript";\nimport { gone } from "./+types/gone";'),
  ],
  invalid: [
    refused("platform", 'import { boat } from "../one/boat";', [BOAT, "boat"]),
    refused("one", 'import { kite } from "../two/kite";', [`${SRC}/two/kite.ts`, "kite"]),
    refused("shared", 'import { person } from "../platform/person";', [
      `${SRC}/platform/person.ts`,
      "person",
    ]),
    refused("shared", 'import { boat } from "../one/boat";', [BOAT, "boat"]),
  ],
});

tester.run("platform-boundary: every import form", rule(), {
  valid: [],
  invalid: [
    refused("platform", 'import boat from "../one/boat";', [BOAT, "default"]),
    refused("platform", 'import { boat as b, oar } from "../one/boat";', [BOAT, "boat"], [BOAT, "oar"]),
    refused("platform", 'import type { Boat } from "../one/boat";', [BOAT, "Boat"]),
    refused("platform", 'import { type Boat } from "../one/boat";', [BOAT, "Boat"]),
    refused("platform", 'import * as boats from "../one/boat";', [BOAT, "*"]),
    refused("platform", 'import "../one/boat";', [BOAT, "*"]),
    refused("platform", 'export { boat as b } from "../one/boat";', [BOAT, "boat"]),
    refused("platform", 'export * from "../one/boat";', [BOAT, "*"]),
    refused("platform", 'export * as boats from "../one/boat";', [BOAT, "*"]),
    refused("platform", 'const load = () => import("../one/boat");', [BOAT, "*"]),
    refused("platform", 'let b: import("../one/boat").Boat;', [BOAT, "Boat"]),
    refused("platform", 'let b: typeof import("../one/boat");', [BOAT, "*"]),
    // Through an index file: the file declaring the name, not the index.
    refused("platform", 'import { boat } from "../assembly/index";', [BOAT, "boat"]),
    refused("platform", 'import { kites } from "../assembly/index";', [`${SRC}/two/kite.ts`, "*"]),
    // An index file taken whole hides nothing.
    refused("platform", 'import * as everything from "../assembly/index";', [INDEX, "*"]),
    refused("platform", 'const load = () => import("../assembly/index");', [INDEX, "*"]),
  ],
});

const LISTED = { [`${SRC}/platform/file.ts`]: { [BOAT]: ["boat"] } };
tester.run("platform-boundary: the list", rule(LISTED), {
  valid: [on("platform", 'import { boat } from "../one/boat";')],
  invalid: [
    refused("platform", 'import { boat, oar } from "../one/boat";', [BOAT, "oar"]),
    { ...on("platform", 'import { today } from "../shared/dates";'), errors: [{ messageId: "stale" }] },
  ],
});

describe("the list's functions", () => {
  const list = { "a.ts": { "x.ts": ["one", "two"], "y.ts": ["*"] }, "b.ts": { "x.ts": ["one"] } };
  const none = () => false;

  it("prunes what is gone and adds nothing", () => {
    expect(
      pruneCrossings(list, { "a.ts": { "x.ts": ["one", "three"] }, "c.ts": { "x.ts": ["one"] } }),
    ).toEqual({
      "a.ts": { "x.ts": ["one"] },
    });
  });

  it("moves an importer and a declaring file, merging where both exist", () => {
    expect(moveCrossings(list, "a.ts", "b.ts")).toEqual({
      "b.ts": { "x.ts": ["one", "two"], "y.ts": ["*"] },
    });
    expect(moveCrossings(list, "x.ts", "y.ts")).toEqual({
      "a.ts": { "y.ts": ["*", "one", "two"] },
      "b.ts": { "y.ts": ["one"] },
    });
  });

  it("lets a move and a rename through", () => {
    expect(grownCrossings(list, moveCrossings(list, "a.ts", "c.ts"), none)).toEqual([]);
    expect(grownCrossings(list, moveCrossings(list, "x.ts", "z.ts"), none)).toEqual([]);
    expect(
      grownCrossings(list, { ...list, "a.ts": { "x.ts": ["one", "renamed"], "y.ts": ["*"] } }, none),
    ).toEqual([]);
  });

  it("pairs a new entry with the one that leaves room for the others", () => {
    const base = { "a.ts": { "x.ts": ["one"] }, "b.ts": { "y.ts": ["one"] } };
    // `a → x: two` can only follow `a → x: one`, which `c → z: one` could take first.
    expect(grownCrossings(base, { "c.ts": { "z.ts": ["one"] }, "a.ts": { "x.ts": ["two"] } }, none)).toEqual(
      [],
    );
  });

  it("names a plain addition and an unrelated swap", () => {
    const added = { from: "c.ts", to: "z.ts", name: "three" };
    expect(grownCrossings(list, { ...list, "c.ts": { "z.ts": ["three"] } }, none)).toEqual([added]);
    expect(grownCrossings(list, { "a.ts": list["a.ts"], "c.ts": { "z.ts": ["three"] } }, none)).toEqual([
      added,
    ]);
  });

  it("leaves out a file whose side changed, and nothing beside it", () => {
    const now = { ...list, "c.ts": { "z.ts": ["three"] }, "d.ts": { "z.ts": ["four"] } };
    expect(grownCrossings(list, now, (path) => path === "c.ts")).toEqual([
      { from: "d.ts", to: "z.ts", name: "four" },
    ]);
  });
});

describe("the real list", () => {
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26, stdio: "pipe" });

  /** What git prints, or null when it answers "none" (exit 1). Any other failure is thrown. */
  const gitOrNone = (/** @type {string[]} */ ...args) => {
    try {
      return git(...args);
    } catch (error) {
      if (/** @type {{ status?: number }} */ (error).status === 1) return null;
      throw error;
    }
  };

  /** The commit this branch left `ref` at, or null where there is no such ref or no shared history. */
  const mergeBase = (/** @type {string} */ ref) =>
    gitOrNone("rev-parse", "--verify", "--quiet", `${ref}^{commit}`) &&
    gitOrNone("merge-base", "HEAD", ref)?.trim();

  /** A file's text at a commit, or null where the commit has no such file. */
  const fileAt = (/** @type {string} */ commit, /** @type {string} */ path) =>
    git("ls-tree", "--name-only", commit, "--", path) ? git("show", `${commit}:${path}`) : null;

  it("names only files that are there", () => {
    const files = new Set(git("ls-files", "packages", "apps/web/app").split("\n"));
    const named = new Set(entriesOf(loadCrossings()).flatMap(({ from, to }) => [from, to]));
    expect([...named].filter((path) => !files.has(path))).toEqual([]);
  });

  it("hasn't grown since dev", async ({ skip }) => {
    const base = mergeBase("dev") || mergeBase("origin/dev");
    const list = base ? fileAt(base, CROSSINGS_PATH) : null;
    const map = base ? fileAt(base, "scripts/eslint/platform-map.mjs") : null;
    if (!list || !map) {
      const why = base ? `no list at the merge base with dev (${base})` : "no merge base with dev here";
      console.log(`the list's growth isn't checked: ${why}`);
      return skip(why);
    }
    const dir = mkdtempSync(join(tmpdir(), "platform-map-"));
    try {
      const file = join(dir, "platform-map.mjs");
      writeFileSync(file, map);
      const before = /** @type {typeof import("./platform-map.mjs")} */ (
        await import(/* @vite-ignore */ pathToFileURL(file).href)
      );
      const changedSide = (/** @type {string} */ path) => before.sideOf(path) !== sideOf(path);
      expect(grownCrossings(JSON.parse(list), loadCrossings(), changedSide)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("is the only way past the rule: no file turns it off", () => {
    const lines =
      gitOrNone(
        "grep",
        "-nE",
        "eslint-disable|caretook/platform-boundary",
        "--",
        "packages",
        "apps/web/app",
      ) ?? "";
    // A comment that names this rule (`eslint-disable`, or `eslint` with its options), or disables every rule.
    const off = lines
      .split("\n")
      .filter((l) => /caretook\/platform-boundary|eslint-disable(-next-line|-line)?\s*(\*\/|--|$)/.test(l));
    expect(off).toEqual([]);
  });
});
