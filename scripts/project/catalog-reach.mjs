// Which integration tests a diff whose only package changes, past Markdown, are i18n
// catalogs can reach, by the module graph (check-body.sh narrows a slice or quick check's related
// integration tests to them). `vitest --changed` follows every import, and every
// service imports the shared catalog index (@caretook/data/i18n), which re-exports
// every English namespace, or the server's (@caretook/data/i18n/server), which
// registers every namespace in both languages: so a reworded catalog picks nearly
// every integration test.
//
// The rule. A catalog module only defines its namespace (no registration, no side
// effect), so its words reach a test's output two ways: through its binding, which
// the test's code holds only by an import, or through an i18next instance that holds
// every namespace and is asked for this one by its name. So the walk starts at the
// test file and the integration project's setup files (from vitest.config.ts) and
// follows every import whole, except into a registry (the two indexes above, LOOKUPS'
// keys). There a name the importer takes that the registry re-exports reaches only
// the module behind it (`import { auth } from "@caretook/data/i18n"` reaches
// en/auth.ts, not en/profilePages.ts); one of its LOOKUPS (a function building an
// i18next instance that holds every namespace, asked for one by name) reaches the
// registry's own imports but the catalogs it registers; and any other name (a list
// of namespaces, the lazy Spanish loaders, a new export) reaches everything the
// registry imports.
// A test is kept when, for a changed catalog file:
//   - the walk reaches it (a binding, or a module that reads it whole);
//   - or it is Spanish, and the walk reaches its English namespace (a screen's
//     builder asking a Spanish instance for that namespace);
//   - or a module the walk reaches, other than a catalog, holds its namespace's name
//     as a string literal, alone or before a key (`"labels"` in words.ts, `"errors"`,
//     i18next's default `"common"`, `"common:actions.save"`): how a lookup by name
//     spells it.
// Type-only imports are erased before tests run, so they reach nothing; an import
// whose names are all type-only still loads its module (verbatimModuleSyntax), which
// binds nothing from a registry.
// Markdown under packages/ (the Spanish review list, the glossary) is passed over: it
// neither makes a diff a catalog diff nor stops one being narrowed. No module opens it
// by path, which `--changed` wouldn't follow either; one that imported it would be
// reached like any other changed file, and its tests kept.
//
// It can't be sure, and the check keeps today's selection, when: a file in the diff
// under packages/ is neither a catalog nor Markdown; a changed catalog names no namespace (a Spanish
// chunk list) or a Spanish one has no English file beside it; a reached catalog nests
// another's key (`$t(…)`, which reads it by name); code reads every namespace an
// i18next instance holds (`getDataByLanguage`, `store.data`); the graph holds a JSON,
// `?query`, require(), import.meta.glob or computed import() import, or one it can't
// resolve; the setup files can't be read; or Vitest's own `--changed` listing names
// a test the whole graph (registries followed whole) doesn't reach: an import the
// walk missed.
//   node scripts/project/catalog-reach.mjs --probe < changed-files
//   → exits 0 when the diff may be narrowed (catalogDiff), 1 when not
//   node scripts/project/catalog-reach.mjs RELATED_LIST < changed-files
//   → "narrowed <kept> <of>" then the kept tests, one per line, or "whole <why>"
//   when it can't narrow (RELATED_LIST: a file of `vitest list --changed`'s tests)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { pathToFileURL } from "node:url";

/** An English or Spanish catalog module (labels and the Spanish chunk lists included), not a test. */
export const CATALOG = /^packages\/data\/src\/i18n\/(?:en|es)\/(?:[^/]+\/)*[^/.]+\.ts$/;
/**
 * The catalog indexes, imported by name: each re-exports or registers every namespace.
 * Each one's LOOKUPS: the exports that only build an i18next instance holding them.
 * @type {ReadonlyMap<string, readonly string[]>}
 */
export const LOOKUPS = new Map([
  ["packages/data/src/i18n/index.ts", []],
  ["packages/data/src/i18n/server.ts", ["serverText", "serverWords"]],
]);

/** Whether the diff is one the module graph may narrow: catalogs, and no other package file but Markdown. */
export const catalogDiff = (/** @type {readonly string[]} */ changed) =>
  changed.some((f) => CATALOG.test(f)) &&
  changed.every((f) => !f.startsWith("packages/") || f.endsWith(".md") || CATALOG.test(f));

/** The graph can't be sure: today's selection runs, and the check says why. */
export class Unsure extends Error {}
export const ALL = "*";
const EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".jsx"];

/** Loads TypeScript's parser from the repo, only when a diff may be narrowed. */
export const typescript = async () => (await import("typescript")).default;

/**
 * A module's imports and string literals. deps: `{ spec, names, reexport }`, names ALL
 * or the bound names (a Set), reexport for `export … from`; bindings: each imported
 * local name's spec; exports: `export { local as name }` (no `from`) pairs; source: the
 * syntax tree. Throws Unsure on an import it can't follow.
 */
export const parse = (ts, file, text) => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  /** @type {{ spec: string, names: typeof ALL | Set<string>, reexport: boolean }[]} */
  const deps = [];
  /** @type {Map<string, string>} */
  const bindings = new Map();
  /** @type {{ name: string, local: string }[]} */
  const exports = [];
  const strings = new Set();
  const unsure = (why) => {
    throw new Unsure(`${why} in ${file}`);
  };
  const literal = (node) =>
    node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;
  const named = (elements) => {
    const names = new Set();
    for (const e of elements) if (!e.isTypeOnly) names.add((e.propertyName ?? e.name).text);
    return names;
  };
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) strings.add(node.text);
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === "data" &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "store"
    )
      unsure("an i18next instance's every namespace (store.data)");
    if (ts.isImportDeclaration(node)) {
      const spec = literal(node.moduleSpecifier);
      const clause = node.importClause;
      if (!clause?.isTypeOnly) {
        /** @type {typeof ALL | Set<string>} */
        let names = new Set();
        const bound = clause?.namedBindings;
        if (clause?.name) bindings.set(clause.name.text, spec);
        if (clause?.name || (bound && ts.isNamespaceImport(bound))) names = ALL;
        if (bound && ts.isNamespaceImport(bound)) bindings.set(bound.name.text, spec);
        if (bound && ts.isNamedImports(bound)) {
          for (const e of bound.elements) if (!e.isTypeOnly) bindings.set(e.name.text, spec);
          if (names !== ALL) names = named(bound.elements);
        }
        deps.push({ spec, names, reexport: false });
      }
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      const clause = node.exportClause;
      if (node.moduleSpecifier) {
        const names = clause && ts.isNamedExports(clause) ? named(clause.elements) : ALL;
        deps.push({ spec: literal(node.moduleSpecifier), names, reexport: true });
      } else if (clause && ts.isNamedExports(clause)) {
        for (const e of clause.elements)
          if (!e.isTypeOnly) exports.push({ name: e.name.text, local: (e.propertyName ?? e.name).text });
      }
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      if (!node.isTypeOnly) unsure("a require() import");
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const arg = node.arguments[0];
      if (callee.kind === ts.SyntaxKind.ImportKeyword) {
        const spec = literal(arg);
        if (spec === undefined) unsure("a computed import()");
        deps.push({ spec, names: ALL, reexport: false });
      } else if (ts.isPropertyAccessExpression(callee) && callee.name.text === "getDataByLanguage") {
        unsure("an i18next instance's every namespace (getDataByLanguage)");
      } else if (ts.isIdentifier(callee) && callee.text === "require") {
        unsure("a require() import");
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "glob" &&
        ts.isMetaProperty(callee.expression)
      ) {
        unsure("an import.meta.glob import");
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === "vi" &&
        ["mock", "doMock", "importActual", "importMock"].includes(callee.name.text)
      ) {
        // A mocked or actual module loads like an import (erring wide); `vi.mock(import("x"))`'s
        // import() is one already.
        const spec = literal(arg);
        if (spec !== undefined) deps.push({ spec, names: ALL, reexport: false });
        else if (!(arg && ts.isCallExpression(arg) && arg.expression.kind === ts.SyntaxKind.ImportKeyword))
          unsure(`a computed vi.${callee.name.text}()`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const { spec } of deps) {
    if (spec === undefined) unsure("an import with no literal path");
    if (spec.includes("?")) unsure(`a ?query import (${spec})`);
    if (spec.endsWith(".json")) unsure(`a JSON import (${spec})`);
  }
  return { deps, bindings, exports, strings, source };
};

/** The workspace's packages by name: their folders and `exports`. */
const workspace = (root) => {
  const packages = new Map();
  for (const group of ["packages", "apps"]) {
    if (!existsSync(join(root, group))) continue;
    for (const dir of readdirSync(join(root, group))) {
      const file = join(root, group, dir, "package.json");
      if (!existsSync(file)) continue;
      const { name, exports } = JSON.parse(readFileSync(file, "utf8"));
      if (name) packages.set(name, { dir: `${group}/${dir}`, exports });
    }
  }
  return packages;
};

/** An exports map's target for a subpath ("." or "./x"), with `*` patterns; undefined when none. */
const exportTarget = (exports, sub) => {
  if (exports === undefined) return undefined;
  if (typeof exports === "string") return sub === "." ? exports : undefined;
  const pick = (target, star) => {
    if (typeof target === "string") return star === undefined ? target : target.replaceAll("*", star);
    throw new Unsure(`a conditional export for ${sub}`);
  };
  if (sub in exports) return pick(exports[sub]);
  for (const [key, target] of Object.entries(exports)) {
    const at = key.indexOf("*");
    if (at < 0) continue;
    const head = key.slice(0, at);
    const tail = key.slice(at + 1);
    if (sub.startsWith(head) && sub.endsWith(tail) && sub.length >= head.length + tail.length)
      return pick(target, sub.slice(head.length, sub.length - tail.length));
  }
  return undefined;
};

/**
 * A resolver from a module and a specifier to a repo path, null for a dependency outside the
 * repo. `isFile` says whether a repo path is a file (by default, in the working tree).
 * @param {string} root
 * @param {(path: string) => boolean} [isFile]
 */
export const resolver = (
  root,
  isFile = (p) => existsSync(join(root, p)) && statSync(join(root, p)).isFile(),
) => {
  const packages = workspace(root);
  const file = (base) => {
    const stem = base.replace(/\.(?:m|c)?js$/, "");
    for (const p of [
      base,
      ...EXTENSIONS.map((e) => stem + e),
      ...EXTENSIONS.map((e) => base + e),
      ...EXTENSIONS.map((e) => `${base}/index${e}`),
    ])
      if (isFile(p)) return p;
    return undefined;
  };
  return (from, spec) => {
    const missing = () => new Unsure(`an import it can't resolve (${spec}) in ${from}`);
    let base;
    if (/^\.\.?(?:\/|$)/.test(spec)) base = posix.normalize(posix.join(posix.dirname(from), spec));
    else if (spec.startsWith("~/") && from.startsWith("apps/web/")) base = `apps/web/app/${spec.slice(2)}`;
    else if (spec.startsWith("node:")) return null;
    else {
      const parts = spec.split("/");
      const name = spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
      const pkg = packages.get(name);
      if (!pkg) {
        if (/^(?:@caretook\/|[~/#])/.test(spec)) throw missing();
        return null; // a dependency from node_modules
      }
      const target = exportTarget(pkg.exports, spec === name ? "." : `.${spec.slice(name.length)}`);
      if (target === undefined) throw missing();
      base = posix.normalize(posix.join(pkg.dir, target));
    }
    const found = file(base);
    if (!found) throw missing();
    return found;
  };
};

/**
 * The integration project's setup and global setup files: the string paths under
 * vitest.config.ts's `integrationProject` (the quarantine setup every project adds
 * only skips tests).
 */
export const setupFiles = (ts, root) => {
  const config = "vitest.config.ts";
  if (!existsSync(join(root, config))) throw new Unsure("no vitest.config.ts to read the setup files from");
  const source = ts.createSourceFile(
    config,
    readFileSync(join(root, config), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const files = new Set();
  let found = false;
  const collect = (node) => {
    if (
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      ["setupFiles", "globalSetup"].includes(node.name.text)
    ) {
      const list = ts.isArrayLiteralExpression(node.initializer)
        ? node.initializer.elements
        : [node.initializer];
      for (const e of list) {
        if (!ts.isStringLiteral(e)) throw new Unsure(`a ${node.name.text} entry it can't read in ${config}`);
        files.add(posix.normalize(e.text));
      }
    }
    ts.forEachChild(node, collect);
  };
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "integrationProject"
    ) {
      found = true;
      collect(node);
    } else ts.forEachChild(node, visit);
  };
  visit(source);
  if (!found || files.size === 0) throw new Unsure(`no integration setup files in ${config}`);
  return [...files];
};

/**
 * The graph reader. `reached(entries, { whole })`: the files the entries reach, each
 * registry by the names taken (or every registry followed whole, `whole`);
 * `strings(file)`: a module's string literals; `namespaces(file)`: the namespace
 * names a catalog defines or translates.
 * @param {string} [root]
 */
export const moduleGraph = async (root = ".") => {
  const ts = await typescript();
  const resolve = resolver(root);
  const parsed = new Map();
  const read = (file) => {
    let p = parsed.get(file);
    if (!p) {
      const { deps, bindings, exports, strings } = parse(ts, file, readFileSync(join(root, file), "utf8"));
      const at = (spec) => resolve(file, spec);
      p = {
        deps: deps.flatMap((d) => {
          const to = at(d.spec);
          return to === null ? [] : [{ file: to, names: d.names, reexport: d.reexport }];
        }),
        bindings: new Map([...bindings].map(([name, spec]) => [name, at(spec)])),
        exports,
        strings,
      };
      parsed.set(file, p);
    }
    return p;
  };
  // A registry's names: what each re-exported name reaches, what a lookup reaches (its
  // imports but the catalogs it registers), and what any other name reaches (all of them).
  const registries = new Map();
  const registry = (file) => {
    let r = registries.get(file);
    if (!r) {
      const { deps, bindings, exports } = read(file);
      const byName = new Map();
      const lookup = [];
      const own = [];
      for (const d of deps) {
        if (d.reexport && d.names !== ALL) for (const n of d.names) byName.set(n, d.file);
        else {
          own.push(d.file);
          if (d.reexport || !CATALOG.test(d.file)) lookup.push(d.file);
        }
      }
      for (const e of exports) {
        const to = bindings.get(e.local);
        if (to) byName.set(e.name, to);
      }
      r = { byName, own, lookup, lookups: LOOKUPS.get(file) ?? [] };
      registries.set(file, r);
    }
    return r;
  };
  return {
    setup: setupFiles(ts, root),
    /**
     * @param {readonly string[]} entries
     * @param {{ whole?: boolean }} [options]
     */
    reached(entries, { whole = false } = {}) {
      const seen = new Set();
      const taken = new Map([...LOOKUPS.keys()].map((f) => [f, new Set()]));
      const queue = [...entries];
      const take = (file, names) => {
        const r = registry(file);
        const had = /** @type {Set<string>} */ (taken.get(file));
        for (const n of names === ALL ? [ALL, ...r.byName.keys()] : names) {
          if (had.has(n)) continue;
          had.add(n);
          if (r.byName.has(n)) queue.push(r.byName.get(n));
          else queue.push(...(r.lookups.includes(n) ? r.lookup : r.own));
        }
      };
      while (queue.length) {
        const file = /** @type {string} */ (queue.pop());
        if (seen.has(file)) continue;
        if (!whole && taken.has(file)) {
          // An entry or re-export straight into a registry: every name.
          take(file, ALL);
          continue;
        }
        seen.add(file);
        for (const d of read(file).deps) {
          if (!whole && taken.has(d.file)) take(d.file, d.names);
          else queue.push(d.file);
        }
      }
      return seen;
    },
    strings: (/** @type {string} */ file) => read(file).strings,
    namespaces(/** @type {string} */ file) {
      if (/^packages\/data\/src\/i18n\/(?:en|es)\/labels\//.test(file)) return ["labels"];
      const names = [];
      const source = ts.createSourceFile(
        file,
        readFileSync(join(root, file), "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      const visit = (node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === "defineNamespace" &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0])
        )
          names.push(node.arguments[0].text);
        if (
          ts.isPropertyAssignment(node) &&
          ts.isIdentifier(node.name) &&
          node.name.text === "ns" &&
          ts.isStringLiteral(node.initializer)
        )
          names.push(node.initializer.text);
        ts.forEachChild(node, visit);
      };
      visit(source);
      return names;
    },
  };
};

/**
 * The related integration tests a catalog-only diff keeps: `{ kept }`, or `{ why }`
 * when it can't be sure (today's selection runs).
 * @param {readonly string[]} changed the diff's paths from the root
 * @param {readonly string[]} related the tests `vitest list --changed` names
 * @param {string} [root]
 */
export const narrowCatalogTests = async (changed, related, root = ".") => {
  if (!catalogDiff(changed))
    return { why: "the diff changes package files other than i18n catalogs and Markdown" };
  try {
    const graph = await moduleGraph(root);
    const diff = new Set(changed);
    // Each changed catalog (deleted ones are gone from the graph too): the files whose
    // reach keeps a test (itself, and a Spanish one's English), and its namespaces.
    const catalogs = [];
    for (const f of changed) {
      if (!CATALOG.test(f) || !existsSync(join(root, f))) continue;
      const names = graph.namespaces(f);
      if (names.length === 0) throw new Unsure(`${f} names no namespace`);
      const files = [f];
      if (f.includes("/i18n/es/")) {
        const english = f.replace("/i18n/es/", "/i18n/en/");
        if (!existsSync(join(root, english))) throw new Unsure(`${f} has no English beside it`);
        files.push(english);
      }
      catalogs.push({ files, names });
    }
    const kept = [];
    for (const test of related) {
      const entries = [test, ...graph.setup];
      if (![...graph.reached(entries, { whole: true })].some((f) => diff.has(f)))
        return { why: `Vitest names ${test}, which the module graph doesn't reach from the diff` };
      const reached = graph.reached(entries);
      const strings = [];
      for (const f of reached) {
        if (!CATALOG.test(f)) strings.push(...graph.strings(f));
        else if ([...graph.strings(f)].some((s) => s.includes("$t("))) throw new Unsure(`${f} nests a key`);
      }
      const byName = (/** @type {string} */ n) => strings.some((s) => s === n || s.startsWith(`${n}:`));
      const keeps =
        [...reached].some((f) => diff.has(f)) ||
        catalogs.some((c) => c.files.some((f) => reached.has(f)) || c.names.some(byName));
      if (keeps) kept.push(test);
    }
    return { kept };
  } catch (e) {
    if (e instanceof Unsure) return { why: `the module graph can't be sure: ${e.message}` };
    throw e;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lines = (/** @type {string} */ text) => text.split("\n").filter(Boolean);
  const changed = lines(readFileSync(0, "utf8"));
  if (process.argv[2] === "--probe") process.exit(catalogDiff(changed) ? 0 : 1);
  const related = lines(readFileSync(process.argv[2], "utf8"));
  const result = await narrowCatalogTests(changed, related);
  if ("why" in result) console.log(`whole ${result.why}`);
  else {
    console.log(`narrowed ${result.kept.length} ${related.length}`);
    for (const t of result.kept) console.log(t);
  }
}
