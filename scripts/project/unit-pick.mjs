// The unit tests a slice or quick check runs: those near its diff, not all of them.
// GitHub's unit shards run every one before a landing. Of the unit tests, it picks
//   - every reader: a test that reaches files by reading them, itself or through a module it
//     imports (`node:fs`, a spawned command, `import.meta.glob`, `?raw`, a file snapshot), which `vitest
//     --changed` can't relate to a change, so any diff may break it;
//   - the tests the diff changes, and those related to it by import (`--changed`), nearest
//     first, up to the bound (int-bound.mjs's order; a changed test is never dropped).
//   node scripts/project/unit-pick.mjs BOUND UNITS_FILE RELATED_FILE < changed-files
//   → `keep <file>` and `drop <file>` lines. UNITS_FILE lists every unit test, RELATED_FILE
//     what `--changed` picks of them, one a line.
import { readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

import { boundTests } from "./int-bound.mjs";

const READS =
  /\bfrom\s*["'](?:node:)?(?:fs|fs\/promises|child_process)["']|\bimport\.meta\.glob\b|\btoMatchFileSnapshot\b|\?raw["']|\b(?:require|import)\(\s*["'](?:node:)?(?:fs|fs\/promises|child_process)["']/;
const SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"'\n]+)["']/g;
const APP = "apps/web/app/";

const readRepo = (/** @type {string} */ path) => {
  try {
    return statSync(path).isFile() ? readFileSync(path, "utf8") : null;
  } catch (error) {
    // No such file. Any other fault stops the pick, and the check then runs every unit test.
    if (["ENOENT", "ENOTDIR"].includes(/** @type {NodeJS.ErrnoException} */ (error).code ?? "")) return null;
    throw error;
  }
};

/**
 * The tests of `units` that read files, themselves or through what they import by a
 * relative or `~/` path. A test that can't be read counts as one.
 * @param {string[]} units @param {(path: string) => string | null} [read] null for no such file
 */
export function readerTests(units, read = readRepo) {
  /** @type {Map<string, string | null>} */ const texts = new Map();
  const text = (/** @type {string} */ path) => {
    if (!texts.has(path)) texts.set(path, read(path));
    return texts.get(path) ?? null;
  };
  /** @type {Map<string, string[]>} */ const imports = new Map();
  const importsOf = (/** @type {string} */ file) => {
    const known = imports.get(file);
    if (known) return known;
    const found = [...(text(file) ?? "").matchAll(SPECIFIER)].flatMap(([, spec = ""]) => {
      const path = spec.startsWith("~/")
        ? APP + spec.slice(2)
        : spec.startsWith(".")
          ? posix.join(posix.dirname(file), spec)
          : null;
      if (!path) return [];
      const at = ["", ".ts", ".tsx", ".mjs", "/index.ts", "/index.tsx"].map((end) => path + end);
      return at.find((p) => text(p) !== null) ?? [];
    });
    imports.set(file, found);
    return found;
  };
  const reads = (/** @type {string} */ test) => {
    if (text(test) === null) return true;
    /** @type {Set<string>} */ const seen = new Set();
    const queue = [test];
    for (let file = queue.pop(); file; file = queue.pop()) {
      if (seen.has(file)) continue;
      seen.add(file);
      if (READS.test(text(file) ?? "")) return true;
      queue.push(...importsOf(file));
    }
    return false;
  };
  return units.filter(reads);
}

/**
 * The unit tests to run for a diff, and the related ones left to CI.
 * @param {{ units: string[], related: string[], changed: string[], bound: number }} at
 * @param {(path: string) => string | null} [read]
 */
export function pickUnits({ units, related, changed, bound }, read = readRepo) {
  const readers = new Set(readerTests(units, read));
  const known = new Set(units);
  const own = changed.filter((f) => known.has(f));
  const near = [...new Set([...own, ...related.filter((f) => known.has(f))])].filter((f) => !readers.has(f));
  const { keep, drop } = boundTests(near, changed, bound, (f) => read(f) ?? "");
  return { keep: [...new Set([...keep, ...readers])].sort(), drop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [boundArg, unitsFile, relatedFile] = process.argv.slice(2);
  const bound = Number(boundArg);
  if (!Number.isInteger(bound) || bound < 0 || !unitsFile || !relatedFile) {
    console.error("usage: unit-pick.mjs BOUND UNITS_FILE RELATED_FILE < changed-files");
    process.exit(2);
  }
  const lines = (/** @type {string} */ s) => s.split("\n").filter(Boolean);
  const { keep, drop } = pickUnits({
    units: lines(readFileSync(unitsFile, "utf8")),
    related: lines(readFileSync(relatedFile, "utf8")),
    changed: lines(readFileSync(0, "utf8")),
    bound,
  });
  for (const f of keep) console.log(`keep ${f}`);
  for (const f of drop) console.log(`drop ${f}`);
}
