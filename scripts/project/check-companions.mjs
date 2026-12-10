// The test files a slice check runs beside the diff's own (check-body.sh): a change
// whose breakage shows first in a test that reaches it only through an import, so the
// tool's check plan (scripts/project/check-plan-rules.json, whose keys the tool fixes)
// never names that test. Each rule: a path pattern from the repo's root, the tests a
// matching change adds, and why.
//   node scripts/project/check-companions.mjs < changed-files
//   → the tests the changed files add, one per line, each once
//   node scripts/project/check-companions.mjs --all
//   → every rule's tests (the diff couldn't be listed), one per line, each once
//   node scripts/project/check-companions.mjs --catalog-only BASE < changed-files
//   → nothing, or "yes" when the diff's only package changes are i18n catalogs
//   (catalogOnly), then the integration tests holding the words the diff against BASE
//   removes or changes in them (catalogWordTests), one per line
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, matchesGlob, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { configDefaults } from "vitest/config";

/** @type {readonly { match: RegExp, tests: readonly string[], why: string }[]} */
export const COMPANIONS = [
  {
    match: /^packages\/api\/src\/connectors\/tools\//,
    tests: ["packages/api/src/connectors/readTools.int.test.ts"],
    why: "every connector tool joins the read tools' privacy and ids cases",
  },
  {
    // The router, the procedure builders, the sync upload procedure, and the modules
    // directly in an area's folder, where its procedures live (not its tests). The
    // connectors' folder is the MCP server's: only its connector.ts is oRPC.
    match:
      /^packages\/api\/src\/(?:(?:router|procedures|sync)\.ts|connectors\/connector\.ts|(?!connectors\/)[^/]+\/[^/.]+\.ts)$/,
    tests: ["packages/api/src/callLimits.int.test.ts"],
    why: "every oRPC procedure the router serves needs a call limit in CALL_LIMITS",
  },
  {
    // The data schema's area folders and their index (not their unit tests).
    match: /^packages\/data\/src\/db\/schema\/(?:index|[^/]+\/[^/.]+)\.ts$/,
    tests: ["packages/data/src/services/accountExport.int.test.ts"],
    why: "every table the export spec exports needs a row in the account export",
  },
  {
    match: /^packages\/data\/src\/i18n\/(?:en|es)\/(?:emails|calendar)\.ts$/,
    tests: ["packages/notifications/src/reminders.int.test.ts"],
    why: "the reminders' test reads the emails and calendar catalogs' words",
  },
  {
    match: /^apps\/web\/app\/lib\/sync\/schema\.ts$/,
    tests: ["apps/web/test/fixtureShape.browser.test.tsx"],
    why: "every device table needs a server schema, or a reason, and a default fixture",
  },
];

/**
 * The tests the changed files add, in rule order, each once.
 * @param {readonly string[]} changed paths from the repo's root
 * @param {typeof COMPANIONS} [rules]
 */
export function companionTests(changed, rules = COMPANIONS) {
  const tests = new Set();
  for (const rule of rules)
    if (changed.some((f) => rule.match.test(f))) for (const t of rule.tests) tests.add(t);
  return [...tests];
}

/** An English or Spanish catalog, labels included: words only, read by every service through the i18n index. */
export const CATALOG = /^packages\/data\/src\/i18n\/(?:en|es)\/(?:[^/]+\/)*[^/]+\.ts$/;

// Vitest's default forceRerunTriggers: a change to one reruns every test under --changed.
const rerunsAll = (/** @type {string} */ f) =>
  configDefaults.forceRerunTriggers.some((g) => matchesGlob(f, g));
const CODE = /\.(?:ts|tsx|mts|js|mjs)$/;
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;
const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".turbo", ".cache"]);

/**
 * The files outside packages/ an integration test can load: what the packages' code,
 * test helpers and integration tests import by a relative path (or the web app's `~/`),
 * followed through their own imports. Unit tests count not: the integration project
 * never loads them.
 * @param {string} [root] the repo's root
 * @returns {Set<string>} paths from the root
 */
export function reachedFromPackages(root = ".") {
  const isFile = (p) => existsSync(join(root, p)) && statSync(join(root, p)).isFile();
  const resolve = (from, spec) => {
    let base;
    if (spec.startsWith("./") || spec.startsWith("../")) base = normalize(join(dirname(from), spec));
    else if (spec.startsWith("~/") && from.startsWith("apps/web/app/"))
      base = join("apps/web/app", spec.slice(2));
    else return null;
    const stem = base.replace(/\.js$/, "");
    for (const p of [
      base,
      `${stem}.ts`,
      `${stem}.tsx`,
      `${base}.mjs`,
      `${base}/index.ts`,
      `${base}/index.tsx`,
    ])
      if (CODE.test(p) && isFile(p)) return p;
    return null;
  };
  const importsOf = (file) =>
    [...readFileSync(join(root, file), "utf8").matchAll(SPECIFIER)]
      .map((m) => resolve(file, m[1]))
      .filter((p) => p !== null);
  const walk = (dir, out) => {
    if (!existsSync(join(root, dir))) return out;
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(p, out);
      } else if (CODE.test(p) && (/\.int\.test\.ts$/.test(p) || !/\.test\.[a-z]+$/.test(p))) out.push(p);
    }
    return out;
  };
  const reached = new Set();
  const queue = walk("packages", [])
    .flatMap(importsOf)
    .filter((p) => !p.startsWith("packages/"));
  while (queue.length) {
    const p = /** @type {string} */ (queue.pop());
    if (reached.has(p) || p.startsWith("packages/")) continue;
    reached.add(p);
    queue.push(...importsOf(p));
  }
  return reached;
}

/**
 * Whether the integration tests `--changed` picks for this diff can be dropped: it
 * changes a catalog, every package file it changes is one, and nothing else it changes
 * is something an integration test loads or what makes Vitest rerun everything. Any
 * other diff keeps `--changed`'s selection.
 * @param {readonly string[]} changed paths from the repo's root
 * @param {() => Set<string>} [reached] the files outside packages/ integration tests load
 */
export function catalogOnly(changed, reached = () => reachedFromPackages()) {
  if (!changed.some((f) => CATALOG.test(f))) return false;
  const others = changed.filter((f) => !CATALOG.test(f));
  if (others.some((f) => f.startsWith("packages/") || rerunsAll(f))) return false;
  if (others.length === 0) return true;
  const loaded = reached();
  return !others.some((f) => loaded.has(f));
}

/**
 * The words a catalog diff removes or changes: its removed lines' string literals, cut
 * at `{{value}}` placeholders and tags, and a removed line with no quote (inside a
 * multi-line literal) whole; pieces under 6 characters say too little to count.
 * @param {string} diff `git diff -U0` of the catalogs
 */
export function oldCatalogWords(diff) {
  const words = new Set();
  for (const line of diff.split("\n")) {
    if (!line.startsWith("-") || line.startsWith("---")) continue;
    const text = line.slice(1);
    const literals = [...text.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`/g)].map(
      (m) => m[1] ?? m[2] ?? m[3] ?? "",
    );
    if (literals.length === 0 && !/["'`]/.test(text)) literals.push(text);
    for (const literal of literals)
      for (const piece of literal.split(/\{\{[^}]*\}\}|<[^>]*>|\$\{[^}]*\}/))
        if (piece.trim().length >= 6) words.add(piece.trim());
  }
  return [...words];
}

/**
 * The integration tests holding any of the words: a test asserting a catalog's
 * wording verbatim reaches it by import only, which a narrowed check doesn't follow.
 * @param {readonly string[]} words
 * @param {string} [root] the repo's root
 */
export function catalogWordTests(words, root = ".") {
  if (words.length === 0) return [];
  const tests = [];
  const walk = (dir) => {
    if (!existsSync(join(root, dir))) return;
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(p);
      } else if (p.endsWith(".int.test.ts")) {
        const text = readFileSync(join(root, p), "utf8");
        if (words.some((w) => text.includes(w))) tests.push(p);
      }
    }
  };
  walk("packages");
  return tests.sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const all = process.argv[2] === "--all";
  if (process.argv[2] === "--catalog-only") {
    const base = process.argv[3];
    if (!base) throw new Error("--catalog-only needs the base to diff against");
    const changed = readFileSync(0, "utf8").split("\n").filter(Boolean);
    if (catalogOnly(changed)) {
      const catalogs = changed.filter((f) => CATALOG.test(f));
      const diff = execFileSync("git", ["diff", "-U0", "--no-renames", base, "--", ...catalogs], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      console.log("yes");
      for (const t of catalogWordTests(oldCatalogWords(diff))) console.log(t);
    }
    process.exit(0);
  }
  const tests = all
    ? [...new Set(COMPANIONS.flatMap((r) => r.tests))]
    : companionTests(readFileSync(0, "utf8").split("\n").filter(Boolean));
  for (const t of tests) console.log(t);
}
