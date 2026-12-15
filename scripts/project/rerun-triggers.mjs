// Vitest's rerun triggers (vitest.config.ts's forceRerunTriggers, from RERUN_PACKAGES and
// RERUN_CONFIGS here): a change to one makes `vitest --changed` pick every test. Of a
// diff's triggers, a slice or quick check (check-body.sh) leaves out of that list the ones
// whose change no test can tell:
//   - a package.json whose `scripts` alone changed (package-diff.mjs): Vitest reads none
//     of it, and a script a test runs is a file of its own;
//   - a Vite or Vitest config whose code is the same (same-code.mjs: comments, whitespace);
//   - the root vitest.config whose code changed only in its projects' `test.include` and
//     `test.exclude` lists: that moves files between projects and changes no test's run.
//     The check lists the integration tests the lists now take in (with the config as it
//     was) and runs those; every unit test runs in every such check anyway.
// Any other change to a trigger keeps every test, and the check says why.
//   node scripts/project/rerun-triggers.mjs BASE < changed-files
//   → per trigger in the diff: "left <file> scripts", "left <file> comments",
//     "left <file> lists" or "kept <file> <why>"
//   node scripts/project/rerun-triggers.mjs --reached RELATED_LIST < changed-files
//   → the changed files the tests RELATED_LIST names reach by the module graph, with the
//     integration setup files, one per line; none when the graph can't be sure
import { existsSync, readFileSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import { pathToFileURL } from "node:url";

/** The package.json files whose change reruns every test, from the repo's root (the workspace's). */
export const RERUN_PACKAGES = ["package.json", "apps/web/package.json", "packages/*/package.json"];
/** The configs whose change reruns every test, as Vitest has them by default. */
export const RERUN_CONFIGS = "**/{vitest,vite}.config.*";

/** Whether a change to `file` (from the repo's root) makes `--changed` pick every test. */
export const isTrigger = (/** @type {string} */ file) =>
  RERUN_PACKAGES.some((p) => matchesGlob(file, p)) || matchesGlob(file, RERUN_CONFIGS);

/** The config that defines the projects, the one whose lists can be told apart. */
const ROOT_CONFIG = /^vitest\.config\.[cm]?[jt]s$/;
const LISTS = new Set(["include", "exclude"]);

/**
 * The config's text with each project's `test.include` and `test.exclude` list emptied:
 * an `include:` or `exclude:` property of an object that is a `test:` property's value.
 * A shorthand (`include,`) or a list built elsewhere stays as it is, so a change there
 * still counts.
 */
export const withoutLists = (ts, file, text) => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  /** @type {[number, number][]} */
  const spans = [];
  const visit = (node) => {
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      LISTS.has(node.name.text) &&
      ts.isObjectLiteralExpression(node.parent) &&
      ts.isPropertyAssignment(node.parent.parent) &&
      ts.isIdentifier(node.parent.parent.name) &&
      node.parent.parent.name.text === "test"
    ) {
      spans.push([node.initializer.getStart(source), node.initializer.end]);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  let out = text;
  for (const [start, end] of spans.reverse()) out = `${out.slice(0, start)}[]${out.slice(end)}`;
  return out;
};

/**
 * Each trigger's verdict. Pure but for TypeScript's parser.
 * @param {string} file
 * @param {string | null} before its text at BASE (null: added)
 * @param {string | null} after its text now (null: deleted)
 * @returns {Promise<{ left: "scripts" | "comments" | "lists" } | { kept: string }>}
 */
export const verdict = async (file, before, after) => {
  if (before === null || after === null) return { kept: `it is ${before === null ? "added" : "deleted"}` };
  if (file.endsWith("package.json")) {
    const { scriptsOnlyChange } = await import("./package-diff.mjs");
    return scriptsOnlyChange(before, after)
      ? { left: "scripts" }
      : { kept: "it changes more than its scripts" };
  }
  const { sameCode } = await import("./same-code.mjs");
  if (await sameCode(file, before, after)) return { left: "comments" };
  if (!ROOT_CONFIG.test(file))
    return { kept: "it changes code (only the root vitest.config's project lists can be told apart)" };
  const { typescript } = await import("./catalog-reach.mjs");
  const ts = await typescript();
  return (await sameCode(file, withoutLists(ts, file, before), withoutLists(ts, file, after)))
    ? { left: "lists" }
    : { kept: "it changes more than its projects' include and exclude lists" };
};

/**
 * The verdicts of the diff's triggers, against the commit HEAD left BASE at.
 * @param {string} base
 * @param {readonly string[]} changed
 * @param {string} [root]
 */
export const triggerVerdicts = async (base, changed, root = ".") => {
  const triggers = changed.filter(isTrigger);
  if (triggers.length === 0) return [];
  const { baseTexts } = await import("./same-code.mjs");
  const out = [];
  for (const [file, before] of baseTexts(base, triggers, root)) {
    const path = join(root, file);
    const after = existsSync(path) ? readFileSync(path, "utf8") : null;
    out.push({ file, ...(await verdict(file, before, after)) });
  }
  return out;
};

/**
 * The changed files the related tests reach by the module graph (with the integration
 * setup files); empty when the graph can't be sure.
 * @param {readonly string[]} changed
 * @param {readonly string[]} related
 * @param {string} [root]
 */
export const reachedChanges = async (changed, related, root = ".") => {
  const { moduleGraph, Unsure } = await import("./catalog-reach.mjs");
  try {
    const graph = await moduleGraph(root);
    const reached = graph.reached([...related, ...graph.setup], { whole: true });
    return changed.filter((f) => reached.has(f));
  } catch (e) {
    if (e instanceof Unsure) return [];
    throw e;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const changed = readFileSync(0, "utf8").split("\n").filter(Boolean);
  if (process.argv[2] === "--reached") {
    const related = readFileSync(process.argv[3] ?? "", "utf8")
      .split("\n")
      .filter(Boolean);
    for (const f of await reachedChanges(changed, related)) console.log(f);
  } else
    for (const v of await triggerVerdicts(process.argv[2] ?? "", changed))
      console.log("left" in v ? `left ${v.file} ${v.left}` : `kept ${v.file} ${v.kept}`);
}
