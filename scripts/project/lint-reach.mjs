// Which files a slice or quick check lints (check-body.sh's static step): the diff's own,
// and those a type it changes could give a new lint error. `eslint .` takes nearly three times
// as long as tsc beside it, so it set the step's length.
//
// The rule. The type-aware rules read the types a file takes from others, so besides the
// changed files it lints the direct importers of each one: static, type-only, `import()`
// and import-type imports alike. An index passes types on, so a module that exports a
// changed module's names again (`export … from`, or an import it exports) is followed, as
// far as it goes, to the files that take one of those names from it, or its namespace.
// The importers of a module the diff deletes count too. A JavaScript file is linted only
// when it changed: eslint.config.js turns the type-aware rules off there.
//
// Every file is linted ("whole"), with the reason, when the diff touches what each file's
// lint depends on (WHOLE below), when a changed file declares types with no import
// (`declare global`, `declare module`), or when an import of a workspace package can't be
// resolved. A file's other unresolved imports (generated route types, styles) are passed over.
//
// What it misses, left to CI's static job, which lints everything before a landing: a lint
// error in a file that takes the changed type only through another module's inferred types
// (a function returning what a changed one returns), or through the generated route types
// (a parent route's loader data). tsc still checks every file for type errors.
//   node scripts/project/lint-reach.mjs < changed-files
//   → "files <changed> <importers>" then the files, one per line, or "whole <why>"
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ALL, Unsure, resolver, typescript } from "./catalog-reach.mjs";

/** What every file's lint depends on: the config, our rules, the program's options and the dependencies. */
const WHOLE = [
  /^eslint\.config\.[cm]?[jt]s$/,
  /^scripts\/eslint\//,
  /(?:^|\/)tsconfig[^/]*\.json$/,
  /(?:^|\/)package\.json$/,
  /^pnpm-(?:lock|workspace)\.yaml$/,
  /\.d\.[cm]?ts$/,
];
const CODE = /\.[cm]?[jt]sx?$/;
const TYPED = /\.(?:[cm]?ts|tsx)$/;
const AMBIENT = /^\s*declare\s+(?:global\b|module\b)/m;

/**
 * A module's imports and exports, types included. takes: names (or ALL) bound from a
 * specifier; passes: what it exports again, as [its name there, its name here] pairs, ALL
 * for `export *`; own: the names it declares and exports; specs: each statement's specifier.
 */
const shape = (ts, file, text) => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  /** @type {{ spec: string, names: typeof ALL | string[] }[]} */
  const takes = [];
  /** @type {{ spec: string, pairs: typeof ALL | [string, string][] }[]} */
  const passes = [];
  const own = new Set();
  /** @type {string[]} */
  const specs = [];
  /** @type {Map<string, { spec: string, name: string }>} */
  const bound = new Map();
  /** @type {[string, string][]} */
  const listed = [];
  for (const node of source.statements) {
    if (ts.isImportDeclaration(node)) {
      const spec = node.moduleSpecifier.text;
      const clause = node.importClause;
      const names = [];
      if (clause?.name) {
        names.push("default");
        bound.set(clause.name.text, { spec, name: "default" });
      }
      const b = clause?.namedBindings;
      if (b && ts.isNamespaceImport(b)) bound.set(b.name.text, { spec, name: ALL });
      else if (b)
        for (const e of b.elements) {
          const name = (e.propertyName ?? e.name).text;
          names.push(name);
          bound.set(e.name.text, { spec, name });
        }
      specs.push(spec);
      takes.push({ spec, names: b && ts.isNamespaceImport(b) ? ALL : names });
    } else if (ts.isExportDeclaration(node)) {
      const clause = node.exportClause;
      const spec = node.moduleSpecifier?.text;
      if (spec) specs.push(spec);
      if (clause && ts.isNamedExports(clause)) {
        const pairs = clause.elements.map((e) => [(e.propertyName ?? e.name).text, e.name.text]);
        if (spec) passes.push({ spec, pairs });
        else listed.push(...pairs);
      } else if (spec) passes.push({ spec, pairs: clause ? [[ALL, clause.name.text]] : ALL });
    } else if (ts.isExportAssignment(node)) {
      if (ts.isIdentifier(node.expression)) listed.push([node.expression.text, "default"]);
      else own.add("default");
    } else if (node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      if (node.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) own.add("default");
      else if (ts.isVariableStatement(node)) {
        const bind = (name) => {
          if (ts.isIdentifier(name)) own.add(name.text);
          else for (const e of name.elements) if (!ts.isOmittedExpression(e)) bind(e.name);
        };
        for (const d of node.declarationList.declarations) bind(d.name);
      } else if (node.name) own.add(node.name.text);
    }
  }
  for (const [local, name] of listed) {
    const from = bound.get(local);
    if (from) passes.push({ spec: from.spec, pairs: [[from.name, name]] });
    else own.add(name);
  }
  return { takes, passes, own, specs };
};

/**
 * The files to lint for a diff, sorted, or why every file is.
 * @param {readonly string[]} changed the diff's paths, deleted ones included
 * @param {readonly string[]} files the repo's files, those there now
 * @param {string} [root]
 * @returns {Promise<{ files: string[], own: number } | { why: string }>}
 */
export const lintReach = async (changed, files, root = ".") => {
  const trigger = changed.find((f) => WHOLE.some((w) => w.test(f)));
  if (trigger) return { why: `the diff touches ${trigger}, which every file's lint depends on` };
  const there = new Set(files);
  const isFile = (/** @type {string} */ f) => there.has(f);
  const read = (/** @type {string} */ f) => readFileSync(join(root, f), "utf8");
  const own = changed.filter((f) => CODE.test(f) && isFile(f));
  const ambient = own.find((f) => TYPED.test(f) && AMBIENT.test(read(f)));
  if (ambient) return { why: `${ambient} declares types other files see with no import` };
  const starts = changed.filter((f) => CODE.test(f) || f.endsWith(".json"));
  if (starts.length === 0) return { files: [], own: 0 };

  const ts = await typescript();
  const gone = new Set(changed.filter((f) => !isFile(f)));
  const resolve = resolver(root, (p) => gone.has(p) || isFile(p));
  const target = (/** @type {string} */ from, /** @type {string} */ spec) => {
    try {
      return resolve(from, spec.replace(/\?.*$/, ""));
    } catch (e) {
      if (!(e instanceof Unsure) || spec.startsWith("@caretook/")) throw e;
      return null;
    }
  };
  /** Each module's importers, with how many times each names it. */
  /** @type {Map<string, Map<string, number>>} */
  const importers = new Map();
  try {
    for (const f of files) {
      if (!CODE.test(f) || !isFile(f)) continue;
      for (const { fileName } of ts.preProcessFile(read(f), true, true).importedFiles) {
        const to = target(f, fileName);
        if (!to) continue;
        const by = importers.get(to) ?? new Map();
        importers.set(to, by.set(f, (by.get(f) ?? 0) + 1));
      }
    }
  } catch (e) {
    if (e instanceof Unsure) return { why: e.message };
    throw e;
  }
  /** @type {Map<string, ReturnType<typeof shape>>} */
  const shapes = new Map();
  const shapeOf = (/** @type {string} */ f) => {
    const s = shapes.get(f) ?? shape(ts, f, isFile(f) ? read(f) : "");
    shapes.set(f, s);
    return s;
  };
  /** Every name a module exports, through its own `export *`s. */
  const exported = (/** @type {string} */ f, seen = new Set()) => {
    const names = new Set();
    if (seen.has(f) || !CODE.test(f)) return names;
    seen.add(f);
    const { own: declared, passes } = shapeOf(f);
    for (const n of declared) names.add(n);
    for (const { spec, pairs } of passes) {
      if (pairs !== ALL) for (const [, name] of pairs) names.add(name);
      else {
        const to = target(f, spec);
        if (to) for (const n of exported(to, seen)) if (n !== "default") names.add(n);
      }
    }
    return names;
  };

  const out = new Set(own);
  /** @type {Map<string, Set<string>>} */
  const followed = new Map();
  /** @type {{ module: string, names: typeof ALL | Set<string> }[]} */
  const queue = starts.map((module) => ({ module, names: ALL }));
  for (const { module, names } of queue) {
    const has = (/** @type {string} */ n) => names === ALL || n === ALL || names.has(n);
    for (const [f, times] of importers.get(module) ?? []) {
      const { takes, passes, specs } = shapeOf(f);
      const here = (/** @type {{ spec: string }} */ d) => target(f, d.spec) === module;
      const passed = new Set();
      for (const { pairs } of passes.filter(here)) {
        if (pairs !== ALL) {
          for (const [there, name] of pairs) if (has(there)) passed.add(name);
        }
        // A deleted module's names are unknown: whoever imports the index is tsc's to check.
        else for (const n of names === ALL ? exported(module) : names) if (n !== "default") passed.add(n);
      }
      const statements = specs.filter((spec) => target(f, spec) === module).length;
      // An import() or import type, which no statement counts, takes the module whole.
      const taken =
        names === ALL ||
        times > statements ||
        takes.some((t) => here(t) && (t.names === ALL || t.names.some(has)));
      if (TYPED.test(f) && (taken || passed.size > 0)) out.add(f);
      const before = followed.get(f) ?? new Set();
      const fresh = new Set([...passed].filter((n) => !before.has(n)));
      if (fresh.size > 0) {
        followed.set(f, new Set([...before, ...fresh]));
        queue.push({ module: f, names: fresh });
      }
    }
  }
  return { files: [...out].sort(), own: own.length };
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const list = (/** @type {string} */ s, /** @type {string} */ by) => s.split(by).filter(Boolean);
  const repo = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const reach = await lintReach(
    list(readFileSync(0, "utf8"), "\n"),
    list(repo, "\0").filter((f) => existsSync(f)),
  );
  if ("why" in reach) console.log(`whole ${reach.why}`);
  else {
    console.log(`files ${reach.own} ${reach.files.length - reach.own}`);
    for (const f of reach.files) console.log(f);
  }
}
