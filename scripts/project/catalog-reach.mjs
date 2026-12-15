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
// A changed catalog that, by its syntax tree against BASE, only adds keys (no value
// changed, no key removed or moved, no spread or computed key; a Spanish one only beside
// the same keys added to its English, else it may replace English shown in its place)
// keeps by itself only the tests that rule keeps and that may see a key added: code
// using the new key is in the diff and picks its own tests, and a key no code names
// changes what a test sees only when it reads the catalog whole or by a computed key.
// So it keeps a test, besides that rule, only when the test takes a registry's every
// catalog, or a module it reaches (readsWhole below): spells an added key; re-exports
// the catalog or one importing it; uses one other than by reading a string from it or
// handing it to an instance (`.of(x)`, `useText`, `textOf`), as iterating, spreading,
// listing, stringifying or snapshotting it, or passing it to a helper, does; or looks a
// key up by a computed key or a whole subtree (`returnObjects`, `getResourceBundle`,
// `getResource` with a computed key or a literal one that is an added key or above one,
// a translator called with a computed key) in its namespace or one it can't tell. A translator is `t`, `x.t`, or a name made by `getFixedT`,
// `.of(x)`, `useText(x)` or `textOf(x)`, here or by a one-expression helper. The CLI
// reads BASE's texts with git when given BASE; without it, no change counts as only
// adding keys.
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
//   node scripts/project/catalog-reach.mjs [BASE] RELATED_LIST < changed-files
//   → "narrowed <kept> <of>" then the kept tests, one per line, or "whole <why>"
//   when it can't narrow (RELATED_LIST: a file of `vitest list --changed`'s tests)
import { execFileSync } from "node:child_process";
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
    // A template's opening text: how a computed key spells its namespace (`notes:${key}`).
    if (ts.isTemplateExpression(node) && node.head.text) strings.add(node.head.text);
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

/** An expression without its parentheses, `as`, `satisfies`, `!` or type assertion. */
const bare = (ts, node) => {
  while (
    node &&
    (ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node) ||
      ts.isTypeAssertionExpression(node))
  )
    node = node.expression;
  return node;
};
/** A string literal's text, undefined for anything else. */
const text = (ts, node) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;
/** A property's static name, undefined when computed. */
const keyOf = (ts, name) =>
  name && (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name))
    ? name.text
    : undefined;

/**
 * The key paths a catalog's change only adds, compared by syntax tree with its text at
 * BASE (each the property names from the object it sits in down, one per string added);
 * undefined when anything else changed: a value, a key removed, renamed or moved, a
 * spread or a computed key in an object it compares, a duplicate key, or code. Comments
 * are passed over.
 * @returns {string[][] | undefined}
 */
export const addedKeys = (ts, file, before, after) => {
  const [was, now] = [before, after].map((t) => ts.createSourceFile(file, t, ts.ScriptTarget.Latest, true));
  /** @type {string[][]} */
  const added = [];
  const doc = (n) => n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode;
  const kids = (n) => n.getChildren().filter((c) => !doc(c));
  // An added value: words, or an object of them.
  const add = (value, path) => {
    if (text(ts, value) !== undefined) return added.push(path) > 0;
    if (!ts.isObjectLiteralExpression(value) || value.properties.length === 0) return false;
    const names = new Set();
    for (const p of value.properties) {
      const name = ts.isPropertyAssignment(p) ? keyOf(ts, p.name) : undefined;
      if (name === undefined || names.has(name) || !add(p.initializer, [...path, name])) return false;
      names.add(name);
    }
    return true;
  };
  const sameObject = (a, b, path) => {
    const props = (o) => {
      const list = [];
      for (const p of o.properties) {
        if (!ts.isPropertyAssignment(p) && !ts.isShorthandPropertyAssignment(p)) return undefined;
        const name = keyOf(ts, p.name);
        if (name === undefined || list.some((e) => e.name === name)) return undefined;
        list.push({ name, p });
      }
      return list;
    };
    const [olds, news] = [props(a), props(b)];
    if (!olds || !news) return false;
    let j = 0;
    const extra = (q) => ts.isPropertyAssignment(q.p) && add(q.p.initializer, [...path, q.name]);
    for (const o of olds) {
      while (j < news.length && news[j].name !== o.name) if (!extra(news[j++])) return false;
      if (j === news.length) return false;
      const n = news[j++];
      if (o.p.kind !== n.p.kind) return false;
      if (ts.isPropertyAssignment(o.p) && !same(o.p.initializer, n.p.initializer, [...path, o.name]))
        return false;
    }
    while (j < news.length) if (!extra(news[j++])) return false;
    return true;
  };
  const same = (a, b, path) => {
    if (a.kind !== b.kind) return false;
    if (ts.isObjectLiteralExpression(a)) return sameObject(a, b, path);
    const [as, bs] = [kids(a), kids(b)];
    if (as.length === 0 && bs.length === 0) return a.getText() === b.getText();
    return as.length === bs.length && as.every((c, i) => same(c, bs[i], path));
  };
  return same(was, now, []) ? added : undefined;
};

/** The calls that hand a catalog whole to an i18next instance, which reads it by name after. */
const REGISTERS = new Set(["useText", "textOf"]);

/**
 * A module's reads of what it imports, for an added key: each import's references
 * (`chain`: the property path read; `register`: handed to an instance by `.of(x)`,
 * `useText(x)` or `textOf(x)`; `other`: anything else, which may read it whole), and its
 * lookups by a computed key or of a whole subtree (`returnObjects`, `getResourceBundle`,
 * `getResource` (`key`: its literal key, if any), a translator called with a computed key: `t`, `x.t`,
 * or one made by `getFixedT`, `.of(x)`, `useText(x)` or `textOf(x)`), each with its
 * namespace when the code spells it (`ns`), the import its translator was made from
 * (`local`), or neither (any namespace).
 */
export const catalogReads = (ts, source) => {
  /** @type {Map<string, { spec: string, name: string }>} */
  const imports = new Map();
  for (const s of source.statements) {
    const clause = ts.isImportDeclaration(s) ? s.importClause : undefined;
    if (!clause || clause.isTypeOnly) continue;
    const spec = /** @type {import("typescript").StringLiteral} */ (s.moduleSpecifier).text;
    if (clause.name) imports.set(clause.name.text, { spec, name: "default" });
    const bound = clause.namedBindings;
    if (bound && ts.isNamespaceImport(bound)) imports.set(bound.name.text, { spec, name: ALL });
    if (bound && ts.isNamedImports(bound))
      for (const e of bound.elements)
        if (!e.isTypeOnly) imports.set(e.name.text, { spec, name: (e.propertyName ?? e.name).text });
  }
  /** @type {Map<string, ({ kind: "chain", path: string[] } | { kind: "register" | "other" })[]>} */
  const uses = new Map();
  /** @type {{ ns?: string | null, local?: string, key?: string }[]} */
  const dynamic = [];
  const nameOf = (callee) =>
    ts.isPropertyAccessExpression(callee)
      ? callee.name.text
      : ts.isIdentifier(callee)
        ? callee.text
        : undefined;
  const registers = (call) => {
    const callee = bare(ts, call.expression);
    return (
      (ts.isPropertyAccessExpression(callee) && callee.name.text === "of") || REGISTERS.has(nameOf(callee))
    );
  };
  // The translator a call makes, if it makes one.
  const made = (call) => {
    const callee = bare(ts, call.expression);
    if (nameOf(callee) === "getFixedT")
      return call.arguments.length > 2 ? { ns: null } : { ns: text(ts, call.arguments[1]) ?? null };
    if (!registers(call)) return undefined;
    const arg = bare(ts, call.arguments[0]);
    return arg && ts.isIdentifier(arg) ? { local: arg.text } : { ns: null };
  };
  // The declaration a name refers to where it is used: the nearest scope declaring it.
  const names = (binding) =>
    ts.isIdentifier(binding)
      ? [binding.text]
      : binding.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : names(e.name)));
  const declaredIn = (scope, name) => {
    const lists = [];
    if (
      ts.isSourceFile(scope) ||
      ts.isBlock(scope) ||
      ts.isModuleBlock(scope) ||
      ts.isCaseClause(scope) ||
      ts.isDefaultClause(scope)
    )
      for (const st of scope.statements) {
        if (ts.isVariableStatement(st)) lists.push(...st.declarationList.declarations);
        else if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) && st.name?.text === name)
          return st;
        else if (ts.isImportDeclaration(st) && st.importClause) {
          const c = st.importClause;
          const bound = c.namedBindings;
          if (
            c.name?.text === name ||
            (bound && ts.isNamespaceImport(bound) && bound.name.text === name) ||
            (bound && ts.isNamedImports(bound) && bound.elements.some((e) => e.name.text === name))
          )
            return st;
        }
      }
    if (ts.isFunctionLike(scope)) lists.push(...scope.parameters);
    if (
      (ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) &&
      scope.initializer &&
      ts.isVariableDeclarationList(scope.initializer)
    )
      lists.push(...scope.initializer.declarations);
    if (ts.isCatchClause(scope) && scope.variableDeclaration) lists.push(scope.variableDeclaration);
    return lists.find((d) => names(d.name).includes(name));
  };
  const declarationOf = (id) => {
    for (let scope = id.parent; scope; scope = scope.parent) {
      const d = declaredIn(scope, id.text);
      if (d) return d;
    }
    return undefined;
  };
  // What a helper returns, when it is one expression: `(words) => words.of(x)`.
  const returned = (d) => {
    const fn = d && ts.isVariableDeclaration(d) ? bare(ts, d.initializer) : d;
    if (
      !fn ||
      !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn) || ts.isFunctionDeclaration(fn)) ||
      !fn.body
    )
      return undefined;
    if (!ts.isBlock(fn.body)) return bare(ts, fn.body);
    const [only] = fn.body.statements;
    return fn.body.statements.length === 1 && ts.isReturnStatement(only)
      ? bare(ts, only.expression)
      : undefined;
  };
  // The translator a name holds where it is called: made here, or by a one-line helper.
  const translator = (id) => {
    const d = declarationOf(id);
    const init =
      d && ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) ? bare(ts, d.initializer) : undefined;
    if (!init || !ts.isCallExpression(init)) return undefined;
    const direct = made(init);
    if (direct) return direct;
    const callee = bare(ts, init.expression);
    const inner = ts.isIdentifier(callee) ? returned(declarationOf(callee)) : undefined;
    return inner && ts.isCallExpression(inner) ? made(inner) : undefined;
  };
  const typed = (node) => {
    for (let p = node.parent; p && !ts.isStatement(p); p = p.parent) if (ts.isTypeNode(p)) return true;
    return false;
  };
  const declares = (node) => {
    const p = node.parent;
    return (
      ts.isImportSpecifier(p) ||
      ts.isImportClause(p) ||
      ts.isNamespaceImport(p) ||
      (ts.isPropertyAccessExpression(p) && p.name === node) ||
      (ts.isPropertyAssignment(p) && p.name === node) ||
      ((ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p)) && p.name === node)
    );
  };
  const use = (node) => {
    let top = node;
    const path = [];
    for (;;) {
      const p = top.parent;
      if (ts.isPropertyAccessExpression(p) && p.expression === top) path.push(p.name.text);
      else if (ts.isElementAccessExpression(p) && p.expression === top) {
        const key = text(ts, p.argumentExpression);
        if (key === undefined) return { kind: "other" };
        path.push(key);
      } else if (bare(ts, p) !== p && p.expression === top) {
        // parentheses, `as` and the like: the same value
      } else break;
      top = p;
    }
    if (path.length) return { kind: "chain", path };
    const call = top.parent;
    return ts.isCallExpression(call) && call.arguments.includes(top) && registers(call)
      ? { kind: "register" }
      : { kind: "other" };
  };
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      if (node.text === "returnObjects") dynamic.push({ ns: null });
      if (imports.has(node.text) && !declares(node) && !typed(node)) {
        const list = uses.get(node.text) ?? [];
        list.push(use(node));
        uses.set(node.text, list);
      }
    } else if (ts.isCallExpression(node)) {
      const callee = bare(ts, node.expression);
      const name = nameOf(callee);
      const [key] = node.arguments;
      if (name === "getResourceBundle" || name === "getResource") {
        const ns = text(ts, node.arguments[1]) ?? null;
        const at = name === "getResource" ? text(ts, node.arguments[2]) : undefined;
        dynamic.push(at === undefined ? { ns } : { ns, key: at });
      }
      if (key && text(ts, key) === undefined) {
        let t;
        if (ts.isCallExpression(callee)) t = made(callee);
        else if (ts.isIdentifier(callee)) t = translator(callee);
        if (!t && name === "t") t = { ns: null };
        if (t) {
          const head = ts.isTemplateExpression(key) ? key.head.text : "";
          const at = head.indexOf(":");
          dynamic.push(at > 0 ? { ns: head.slice(0, at) } : t);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { imports, uses, dynamic };
};

/**
 * What a catalog's export holds at a property path, read from its syntax tree:
 * "string" (a string, or past one), "object", or "unknown" (a key it can't find, a
 * spread, a value it can't follow). Follows `defineNamespace(ns, text)`, local
 * constants and imports from other files.
 */
const holds = (ts, root, resolve, file, name, path) => {
  const sources = new Map();
  const sourceOf = (f) => {
    if (!sources.has(f))
      sources.set(
        f,
        ts.createSourceFile(f, readFileSync(join(root, f), "utf8"), ts.ScriptTarget.Latest, true),
      );
    return sources.get(f);
  };
  let steps = 0;
  const exported = (f, n, rest) => {
    for (const s of sourceOf(f).statements) {
      if (n === "default" && ts.isExportAssignment(s)) return value(f, s.expression, rest);
      if (ts.isVariableStatement(s) && s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
        for (const d of s.declarationList.declarations)
          if (ts.isIdentifier(d.name) && d.name.text === n) return value(f, d.initializer, rest);
    }
    return "unknown";
  };
  const local = (f, id, rest) => {
    for (const s of sourceOf(f).statements) {
      if (ts.isVariableStatement(s))
        for (const d of s.declarationList.declarations)
          if (ts.isIdentifier(d.name) && d.name.text === id) return value(f, d.initializer, rest);
      const clause = ts.isImportDeclaration(s) ? s.importClause : undefined;
      if (!clause) continue;
      const spec = /** @type {import("typescript").StringLiteral} */ (s.moduleSpecifier).text;
      let imported;
      if (clause.name?.text === id) imported = "default";
      const bound = clause.namedBindings;
      if (bound && ts.isNamedImports(bound))
        for (const e of bound.elements) if (e.name.text === id) imported = (e.propertyName ?? e.name).text;
      if (imported === undefined) continue;
      const to = resolve(f, spec);
      return to ? exported(to, imported, rest) : "unknown";
    }
    return "unknown";
  };
  const value = (f, node, rest) => {
    if (++steps > 10_000) return "unknown";
    node = bare(ts, node);
    if (!node) return "unknown";
    if (text(ts, node) !== undefined || ts.isTemplateExpression(node) || ts.isNumericLiteral(node))
      return "string";
    if (ts.isIdentifier(node)) return local(f, node.text, rest);
    if (
      ts.isCallExpression(node) &&
      nameOfCall(ts, node) === "defineNamespace" &&
      node.arguments.length === 2
    ) {
      if (rest.length === 0) return "object";
      if (rest[0] === "ns") return value(f, node.arguments[0], rest.slice(1));
      return rest[0] === "text" ? value(f, node.arguments[1], rest.slice(1)) : "unknown";
    }
    if (!ts.isObjectLiteralExpression(node)) return "unknown";
    if (rest.length === 0) return "object";
    for (const p of node.properties) {
      if (ts.isPropertyAssignment(p) && keyOf(ts, p.name) === rest[0])
        return value(f, p.initializer, rest.slice(1));
      if (ts.isShorthandPropertyAssignment(p) && p.name.text === rest[0])
        return local(f, p.name.text, rest.slice(1));
    }
    return "unknown";
  };
  return exported(file, name, path);
};
const nameOfCall = (ts, call) => {
  const callee = bare(ts, call.expression);
  return ts.isIdentifier(callee) ? callee.text : undefined;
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
      const { deps, bindings, exports, strings, source } = parse(
        ts,
        file,
        readFileSync(join(root, file), "utf8"),
      );
      const at = (spec) => resolve(file, spec);
      p = {
        deps: deps.flatMap((d) => {
          const to = at(d.spec);
          return to === null ? [] : [{ file: to, names: d.names, reexport: d.reexport }];
        }),
        bindings: new Map([...bindings].map(([name, spec]) => [name, at(spec)])),
        exports,
        strings,
        source,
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
  // The walk: the files reached, and whether a registry name was taken that brings every
  // catalog it imports (a list of namespaces, the Spanish loaders, `import *`).
  const walk = (/** @type {readonly string[]} */ entries, whole = false) => {
    const seen = new Set();
    let everyCatalog = false;
    const taken = new Map([...LOOKUPS.keys()].map((f) => [f, new Set()]));
    const queue = [...entries];
    const take = (file, names) => {
      const r = registry(file);
      const had = /** @type {Set<string>} */ (taken.get(file));
      for (const n of names === ALL ? [ALL, ...r.byName.keys()] : names) {
        if (had.has(n)) continue;
        had.add(n);
        if (r.byName.has(n)) queue.push(r.byName.get(n));
        else if (r.lookups.includes(n)) queue.push(...r.lookup);
        else {
          everyCatalog = true;
          queue.push(...r.own);
        }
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
    return { files: seen, everyCatalog };
  };
  // A module's reads of catalogs, found once: `uses`, each catalog import's references
  // (`chain`: the property path read from it; `register`: handed whole to an i18next
  // instance by `.of(x)`, `useText(x)` or `textOf(x)`; `other`: anything else, which may
  // read it whole); `imports`, each local import name's specifier and imported name;
  // `dynamic`, its lookups by a key or namespace the code computes, or of a whole subtree
  // (`ns`: the namespace when the code spells it, else null; `local`: the catalog import
  // the translator was made from).
  const readsOf = new Map();
  const reads = (/** @type {string} */ file) => {
    let r = readsOf.get(file);
    if (!r) {
      r = catalogReads(ts, read(file).source);
      readsOf.set(file, r);
    }
    return r;
  };
  return {
    setup: setupFiles(ts, root),
    /**
     * @param {readonly string[]} entries
     * @param {{ whole?: boolean }} [options]
     */
    reached: (entries, { whole = false } = {}) => walk(entries, whole).files,
    /** The walk without registries followed whole, and whether it took every catalog of one. */
    reach: (/** @type {readonly string[]} */ entries) => walk(entries),
    /** A non-catalog module's imports, their uses and its computed lookups. */
    reads,
    /** A module's dependencies, resolved. */
    deps: (/** @type {string} */ file) => read(file).deps,
    /** A specifier's file from a module, null outside the repo. */
    resolve,
    /** A registry's re-exported names, each to its module; undefined for any other file. */
    reexported: (/** @type {string} */ file) => (LOOKUPS.has(file) ? registry(file).byName : undefined),
    /** What a catalog's export holds at a property path: "string", "object" or "unknown". */
    holds: (/** @type {string} */ file, /** @type {string} */ name, /** @type {readonly string[]} */ path) =>
      holds(ts, root, resolve, file, name, path),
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

/** The key forms a lookup may spell an added key path in: it and its tails of two or more names, with and without a plural or context suffix. */
const keyForms = (/** @type {readonly string[][]} */ paths) => {
  const forms = new Set();
  for (const p of paths)
    for (let i = 0; i <= p.length - Math.min(2, p.length); i++) {
      const key = p.slice(i).join(".");
      forms.add(key);
      forms.add(key.replace(/_[A-Za-z]+$/, ""));
    }
  return [...forms];
};

/**
 * Each catalog's text at BASE (null where it had none), from the merge base of BASE and HEAD.
 * @param {string} base
 * @param {readonly string[]} files
 * @param {string} [root]
 */
export const baseCatalogs = (base, files, root = ".") => {
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: "pipe" });
  const from = git("merge-base", base, "HEAD").trim();
  const there = new Set(
    files.length ? git("ls-tree", "-r", "-z", "--name-only", from, "--", ...files).split("\0") : [],
  );
  return new Map(files.map((f) => [f, there.has(f) ? git("show", `${from}:${f}`) : null]));
};

/**
 * The related integration tests a catalog-only diff keeps: `{ kept }`, or `{ why }`
 * when it can't be sure (today's selection runs).
 * @param {readonly string[]} changed the diff's paths from the root
 * @param {readonly string[]} related the tests `vitest list --changed` names
 * @param {string} [root]
 * @param {ReadonlyMap<string, string | null>} [before] each changed catalog's text at BASE
 *   (null: none); without it, no change counts as only adding keys
 */
export const narrowCatalogTests = async (changed, related, root = ".", before = undefined) => {
  if (!catalogDiff(changed))
    return { why: "the diff changes package files other than i18n catalogs and Markdown" };
  try {
    const graph = await moduleGraph(root);
    const diff = new Set(changed);
    // Each changed catalog (deleted ones are gone from the graph too): the files whose
    // reach keeps a test (itself, and a Spanish one's English), its namespaces, and the
    // key paths it only adds (`added`, when nothing else in it changed).
    /** @type {{ file: string, files: string[], names: string[], added?: string[][] }[]} */
    const catalogs = [];
    const ts = await typescript();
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
      const was = before?.get(f);
      const added =
        typeof was === "string" ? addedKeys(ts, f, was, readFileSync(join(root, f), "utf8")) : undefined;
      catalogs.push({ file: f, files, names, added });
    }
    // A Spanish key added where English had one already replaces English shown in its
    // place: a Spanish addition counts only beside the same addition to its English.
    for (const c of catalogs) {
      if (!c.added || c.files.length === 1) continue;
      const english = catalogs.find((e) => e.file === c.files[1])?.added;
      const theirs = new Set(english?.map((p) => p.join(".")));
      const matched = (/** @type {string[]} */ p) => {
        const key = (p[0] === "text" ? p.slice(1) : p).join(".");
        return theirs.has(key) || theirs.has(key.replace(/_many$/, "_other"));
      };
      if (!english || !c.added.every(matched)) c.added = undefined;
    }
    // The diff's files whose reach keeps a test: all but the catalogs that only add keys.
    const reaching = new Set(changed.filter((f) => !catalogs.some((c) => c.added && c.file === f)));
    const kept = [];
    for (const test of related) {
      const entries = [test, ...graph.setup];
      if (![...graph.reached(entries, { whole: true })].some((f) => diff.has(f)))
        return { why: `Vitest names ${test}, which the module graph doesn't reach from the diff` };
      const { files: reached, everyCatalog } = graph.reach(entries);
      const strings = [];
      for (const f of reached) {
        if (!CATALOG.test(f)) strings.push(...graph.strings(f));
        else if ([...graph.strings(f)].some((s) => s.includes("$t("))) throw new Unsure(`${f} nests a key`);
      }
      const byName = (/** @type {string} */ n) => strings.some((s) => s === n || s.startsWith(`${n}:`));
      const keeps =
        [...reached].some((f) => reaching.has(f)) ||
        catalogs.some(
          (c) =>
            (c.files.some((f) => reached.has(f)) || c.names.some(byName)) &&
            (!c.added || everyCatalog || readsWhole(graph, reached, strings, c)),
        );
      if (keeps) kept.push(test);
    }
    return { kept };
  } catch (e) {
    if (e instanceof Unsure) return { why: `the module graph can't be sure: ${e.message}` };
    throw e;
  }
};

/**
 * Whether a test's code may see keys added to catalog `c`: it spells one (a lookup of a
 * key that was missing); a module re-exports the catalog or one that imports it (a
 * carrier); it uses a carrier other than by reading a string from it or handing it to an
 * instance (an object read whole: iterated, spread, listed, stringified or snapshotted,
 * here or in a helper it is passed to); or it looks a key up by a computed key or a whole
 * subtree in the catalog's namespace or in one it can't tell.
 */
const readsWhole = (graph, reached, strings, c) => {
  const carriers = new Set([c.file]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of reached)
      if (CATALOG.test(f) && !carriers.has(f) && graph.deps(f).some((d) => carriers.has(d.file))) {
        carriers.add(f);
        grew = true;
      }
  }
  const forms = keyForms(c.added);
  const spells = (/** @type {string} */ s) =>
    forms.some((k) => s === k || s.endsWith(`.${k}`) || s.endsWith(`:${k}`));
  if (strings.some(spells)) return true;
  // Whether a literal key reads an added key or a subtree holding one (`body` above an
  // added `body.one`), matched against each tail of an added path, so the namespace's
  // `text` wrapper doesn't hide it.
  const tails = c.added.flatMap((p) => p.map((_, i) => p.slice(i).join(".")));
  const holdsAdded = (/** @type {string} */ key) => tails.some((k) => k === key || k.startsWith(`${key}.`));
  for (const f of reached) {
    if (CATALOG.test(f)) continue;
    if (graph.deps(f).some((d) => d.reexport && carriers.has(d.file))) return true;
    const { imports, uses, dynamic } = graph.reads(f);
    // What a local import name binds: a catalog's export, through a registry's re-export.
    const bound = (/** @type {string} */ local) => {
      const i = imports.get(local);
      const to = i && graph.resolve(f, i.spec);
      if (!i || !to) return undefined;
      const names = graph.reexported(to);
      if (!names) return { file: to, name: i.name };
      const file = names.get(i.name);
      return file ? { file, name: i.name } : undefined;
    };
    for (const [local, list] of uses) {
      const at = bound(local);
      if (!at || !carriers.has(at.file)) continue;
      for (const u of list) {
        if (u.kind === "register") continue;
        if (u.kind === "other") return true;
        const [name, path] = at.name === ALL ? [u.path[0], u.path.slice(1)] : [at.name, u.path];
        if (graph.holds(at.file, name, path) !== "string" || spells(path.join("."))) return true;
      }
    }
    for (const d of dynamic) {
      if (d.local === undefined) {
        if (d.key !== undefined && !holdsAdded(d.key)) continue;
        if (d.ns == null || c.names.includes(d.ns)) return true;
        continue;
      }
      const at = bound(d.local);
      if (!at || !CATALOG.test(at.file) || graph.namespaces(at.file).some((n) => c.names.includes(n)))
        return true;
    }
  }
  return false;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lines = (/** @type {string} */ text) => text.split("\n").filter(Boolean);
  const changed = lines(readFileSync(0, "utf8"));
  const args = process.argv.slice(2);
  if (args[0] === "--probe") process.exit(catalogDiff(changed) ? 0 : 1);
  const [base, list] = args.length > 1 ? args : [undefined, args[0]];
  const related = lines(readFileSync(list, "utf8"));
  let before;
  if (base !== undefined && catalogDiff(changed)) {
    try {
      before = baseCatalogs(
        base,
        changed.filter((f) => CATALOG.test(f)),
      );
    } catch (e) {
      console.error(
        `catalog-reach.mjs: no catalog counts as only adding keys: git couldn't read BASE (${e.message.split("\n")[0]})`,
      );
    }
  }
  const result = await narrowCatalogTests(changed, related, ".", before);
  if ("why" in result) console.log(`whole ${result.why}`);
  else {
    console.log(`narrowed ${result.kept.length} ${related.length}`);
    for (const t of result.kept) console.log(t);
  }
}
