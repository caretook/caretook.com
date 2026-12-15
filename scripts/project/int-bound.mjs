// The bound on a slice or quick check's related integration tests (B-2317): past it,
// check-body.sh keeps those nearest the change and names the rest, which the landing's
// CI tier runs. `vitest --changed` follows every import, so a change to a shared module
// picked every integration test (one slice check ran 223 of 223, 314 s of a 655 s check
// against the quick aim of 300 s). Modeled on Risa's importer bound (RISA_IMPORTER_BOUND,
// loops/importer-tests.ts).
//
// A test the diff changes, or one the check must run anyway (its own and companion files),
// is always kept, whatever the bound; then, up to it, the nearest first:
//   1. a test named like a changed module (rules.ts: rules.int.test.ts);
//   2. a test importing a changed module by a relative path (one hop);
//   3. the rest;
// each rank by how many leading folders it shares with a changed file (most first), then
// by name. Reading a test fails soft: it ranks as one that imports nothing.
//   node scripts/project/int-bound.mjs BOUND KEEP_FILE < related-tests
//   → `keep <file>` and `drop <file>` lines, the kept in rank order; KEEP_FILE lists the
//     diff's files and the tests to keep, one a line
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

const TEST = /\.(int\.)?test\.[cm]?[jt]sx?$/;
const SPECIFIER = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"'\n]+)["']/g;
const EXT = /\.[cm]?[jt]sx?$/;

/** A module path as an import names it: no extension, no trailing /index. */
const bare = (file) => file.replace(EXT, "").replace(/\/index$/, "");

/** How many leading folders A and B share. */
export function sharedDepth(a, b) {
  const x = posix.dirname(a).split("/");
  const y = posix.dirname(b).split("/");
  let n = 0;
  while (n < x.length && n < y.length && x[n] === y[n] && x[n] !== ".") n++;
  return n;
}

/** The modules TEXT (the test FILE's) imports by a relative path, bare. */
export function relativeImports(file, text) {
  const out = new Set();
  for (const m of text.matchAll(SPECIFIER)) {
    const spec = m[1];
    if (spec.startsWith(".")) out.add(bare(posix.normalize(posix.join(posix.dirname(file), spec))));
  }
  return out;
}

/**
 * RELATED split by BOUND: `keep` (rank order) and `drop` (by name). KEEP: the diff's files
 * and the tests to keep. READ(file) gives a test's text, or throws.
 */
export function boundTests(related, keep, bound, read = (f) => readFileSync(f, "utf8")) {
  const must = new Set(keep);
  const modules = keep.filter((f) => !TEST.test(f) && EXT.test(f));
  const stems = new Set(modules.map((f) => bare(f)));
  const names = new Set(modules.map((f) => posix.basename(f).replace(EXT, "")).filter((n) => n !== "index"));
  const rank = (test) => {
    const name = posix.basename(test).replace(TEST, "");
    if (names.has(name)) return 1;
    let text;
    try {
      text = read(test);
    } catch {
      return 3;
    }
    for (const m of relativeImports(test, text)) if (stems.has(m)) return 2;
    return 3;
  };
  const depth = (test) => Math.max(0, ...keep.map((f) => sharedDepth(test, f)));
  const kept = [];
  const rest = [];
  for (const t of [...new Set(related)]) (must.has(t) ? kept : rest).push(t);
  const ranked = rest
    .map((t) => ({ t, r: rank(t), d: depth(t) }))
    .sort((a, b) => a.r - b.r || b.d - a.d || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0))
    .map((x) => x.t);
  const room = Math.max(0, bound - kept.length);
  return {
    keep: [...kept.sort(), ...ranked.slice(0, room)],
    drop: ranked.slice(room).sort(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [boundArg, keepFile] = process.argv.slice(2);
  const bound = Number(boundArg);
  if (!Number.isInteger(bound) || bound < 0 || !keepFile) {
    console.error("usage: int-bound.mjs BOUND KEEP_FILE < related-tests");
    process.exit(2);
  }
  const lines = (s) => s.split("\n").filter(Boolean);
  const { keep, drop } = boundTests(
    lines(readFileSync(0, "utf8")),
    lines(readFileSync(keepFile, "utf8")),
    bound,
  );
  for (const f of keep) console.log(`keep ${f}`);
  for (const f of drop) console.log(`drop ${f}`);
}
