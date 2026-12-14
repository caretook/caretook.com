// Which of a diff's files under packages/ changed only in their comments or whitespace: no
// test can tell, so a slice or quick check (check-body.sh) picks none for them. It parses
// both versions with TypeScript and compares their syntax trees, token by token (the shape
// too: a line break after `return` is whitespace that changes the code). A comment a tool
// reads (DIRECTIVE) counts as code, and so does a file added, deleted or moved, one that
// doesn't parse, and anything but TypeScript and JavaScript (SQL, JSON).
//   node scripts/project/same-code.mjs BASE < changed-files
//   → the files whose code is the same as where HEAD left BASE, one per line
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { typescript } from "./catalog-reach.mjs";

/** A package's module, the kind that can be judged here and followed by its imports. */
export const PACKAGE_CODE = /^packages\/.*\.[cm]?[jt]sx?$/;
/** A comment that a compiler, bundler, linter or test runner reads. */
const DIRECTIVE =
  /^#!|^\/\/\/|@ts-|@vite|@vitest|@jsx|[@#]__[A-Z_]+__|eslint|prettier-ignore|\b(?:v8|c8|istanbul|node:coverage)\b|webpack|source(?:Mapping)?URL/;

/** A module's tokens and tree shape, its directive comments in place; null when it doesn't parse. */
const codeOf = (ts, file, text) => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length > 0) return null;
  return nodeCode(ts, source, source);
};

/**
 * One node's tokens and tree shape, its directive comments in place: two nodes are the
 * same code when these are equal.
 */
export const nodeCode = (ts, source, root) => {
  const text = source.text;
  /** @type {(string | number)[]} */
  const out = [];
  const visit = (node) => {
    const children = node.getChildren(source).filter((child) => !ts.isJSDoc(child));
    if (children.length > 0) {
      out.push("(", node.kind);
      for (const child of children) visit(child);
      out.push(")");
      return;
    }
    // JSX text's whitespace is content; before any other token lies only what isn't code.
    const start = node.kind === ts.SyntaxKind.JsxText ? node.pos : node.getStart(source);
    const before = text.slice(node.pos, start);
    for (const line of before.split("\n")) if (DIRECTIVE.test(line.trim())) out.push(line.trim());
    out.push(node.kind, text.slice(start, node.end));
  };
  visit(root);
  return JSON.stringify(out);
};

/**
 * Whether two versions of a module are the same code.
 * @param {string} file its path (the extension says how to parse it)
 * @param {string} before
 * @param {string} after
 */
export const sameCode = async (file, before, after) => {
  const ts = await typescript();
  const code = codeOf(ts, file, before);
  return code !== null && code === codeOf(ts, file, after);
};

/**
 * The text each of `files` had at the commit HEAD left `base` at (what `vitest --changed`
 * compares with), null for one it didn't have. Throws when git can't say.
 * @param {string} base
 * @param {readonly string[]} files
 * @param {string} [root]
 * @returns {Map<string, string | null>}
 */
export const baseTexts = (base, files, root = ".") => {
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const from = git("merge-base", base, "HEAD").trim();
  const there = new Set(
    files.length ? git("ls-tree", "-r", "-z", "--name-only", from, "--", ...files).split("\0") : [],
  );
  return new Map(files.map((f) => [f, there.has(f) ? git("show", `${from}:${f}`) : null]));
};

/**
 * The changed files whose code is the same as before.
 * @param {string} base
 * @param {readonly string[]} changed
 * @param {string} [root]
 */
export const commentOnly = async (base, changed, root = ".") => {
  const files = changed.filter((f) => PACKAGE_CODE.test(f) && existsSync(join(root, f)));
  const same = [];
  if (files.length === 0) return same;
  for (const [file, before] of baseTexts(base, files, root))
    if (before !== null && (await sameCode(file, before, readFileSync(join(root, file), "utf8"))))
      same.push(file);
  return same;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const f of await commentOnly(
    process.argv[2] ?? "",
    readFileSync(0, "utf8").split("\n").filter(Boolean),
  ))
    console.log(f);
