// Which integration tests a change to modules under packages/ can reach, by the module
// graph, when an index file is followed by the names its importer takes (check-body.sh
// narrows a slice or quick check's related integration tests to them). `vitest --changed`
// follows every import whole, and tests and services import through the package indexes,
// so one service or rules module picks nearly every integration test.
//
// The rule. An index is a module of nothing but imports it exports again, `export … from`
// and types: it runs nothing of its own. A name taken from one reaches the module behind
// that name, through as many indexes as there are. Every other module is followed whole.
// What an index loads beside the names taken runs too, so a module that can do something
// when it loads (`effects`: a statement, an assignment or a call that isn't a known
// schema builder or collection), or that is in an import cycle (it may read a module not
// run yet), is reached by every test that loads it, and followed.
// A test is kept when:
//   - Vitest names it for the rest of the diff (REST_LIST);
//   - or the walk from it and the integration setup files reaches a changed module, now or
//     as the code was at BASE (an effect, an import or an export the change took away);
//   - or the change alters which of those modules it loads, or their order;
//   - or it runs another program (node:child_process, worker threads) or reads source
//     files by path (node:fs and ".ts"): its imports don't say what it uses.
// And each changed module keeps one test that loads it, so a module that throws as it
// loads fails somewhere.
//
// It can't be sure, and the check keeps today's selection, when the graph holds an import
// it can't follow (catalog-reach.mjs's list), a name no module behind an index exports, or
// Vitest names a test the whole graph doesn't reach from the diff.
//   node scripts/project/index-reach.mjs --probe < changed-files
//   → exits 0 when the diff changes a module under packages/ that isn't a test, 1 when not
//   node scripts/project/index-reach.mjs --rest < changed-files
//   → the changed files this can't follow, whose tests Vitest alone picks, one per line
//   node scripts/project/index-reach.mjs BASE RELATED_LIST REST_LIST < changed-files
//   → "narrowed <kept> <of>" then the kept tests, one per line, or "whole <why>" when it
//   can't narrow (the lists: files of the tests `vitest list --changed` names for the
//   whole diff and for the --rest files)
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ALL, Unsure, parse, resolver, setupFiles, typescript } from "./catalog-reach.mjs";
import { PACKAGE_CODE, baseTexts } from "./same-code.mjs";

/** A changed module this can follow: a package's code, but not a config that reruns every test. */
const followed = (/** @type {string} */ f) =>
  PACKAGE_CODE.test(f) && !/(?:^|\/)(?:vite|vitest)\.config\.[^/]+$/.test(f);

/** Whether the diff holds a module an index may stand in front of. */
export const indexDiff = (/** @type {readonly string[]} */ changed) =>
  changed.some((f) => followed(f) && !/\.test\.[a-z]+$/.test(f));

/** The packages whose calls only build a schema, a table or a query. */
const BUILDERS = /^(?:zod|drizzle-orm|drizzle-zod)(?:\/|$)/;
/** Their members that write to the package's own state. */
const WRITES = new Set(["config", "setErrorMap", "globalRegistry", "register", "meta", "describe"]);
/** Built-ins that `new` makes without touching anything else. */
const COLLECTIONS = new Set(["Set", "Map", "WeakSet", "WeakMap"]);

/** Whether a module can do something when it loads beyond defining its own names. */
const effects = (ts, source) => {
  const builders = new Set();
  const declared = new Set();
  for (const s of source.statements) {
    if (!ts.isImportDeclaration(s) || !s.importClause) continue;
    const { name, namedBindings: bound } = s.importClause;
    const names = [name, bound && ts.isNamespaceImport(bound) ? bound.name : undefined].filter(Boolean);
    if (bound && ts.isNamedImports(bound)) names.push(...bound.elements.map((e) => e.name));
    for (const n of names) (BUILDERS.test(s.moduleSpecifier.text) ? builders : declared).add(n.text);
  }
  // A call on a builder's chain: `z.object({…}).nullable()`, `sql\`…\``.
  const builds = (node) => {
    for (;;) {
      if (ts.isPropertyAccessExpression(node)) {
        if (WRITES.has(node.name.text)) return false;
      } else if (!ts.isCallExpression(node)) return ts.isIdentifier(node) && builders.has(node.text);
      node = node.expression;
    }
  };
  const acts = (node) => {
    // A class's `extends` is a type node that holds an expression.
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return false;
    if (ts.isCallExpression(node) && !builds(node.expression)) return true;
    if (ts.isTaggedTemplateExpression(node) && !builds(node.tag)) return true;
    if (ts.isNewExpression(node)) {
      const made = node.expression;
      if (!ts.isIdentifier(made) || !COLLECTIONS.has(made.text) || declared.has(made.text)) return true;
    }
    if (
      ts.isAwaitExpression(node) ||
      ts.isDeleteExpression(node) ||
      ts.isPostfixUnaryExpression(node) ||
      ts.isDecorator(node) ||
      (ts.isPrefixUnaryExpression(node) &&
        [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator)) ||
      (ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
    )
      return true;
    // A function runs when it is called; one handed to a builder may be called at once.
    if (ts.isFunctionLike(node) && !ts.isCallExpression(node.parent)) return false;
    return ts.forEachChild(node, (child) => acts(child) || undefined) ?? false;
  };
  return source.statements.some((s) => {
    if (ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) return false;
    if (ts.isFunctionDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s))
      return false;
    if (
      ts.isVariableStatement(s) ||
      ts.isClassDeclaration(s) ||
      ts.isEnumDeclaration(s) ||
      ts.isExportAssignment(s)
    )
      return acts(s);
    return true;
  });
};

/**
 * What a module exports: `own` names, `from` (a name's module and its name there, ALL for
 * the module itself), `stars` (each `export *`'s module) and `plain`, whether it is an index.
 */
const exportsOf = (ts, source, at) => {
  const own = new Set();
  const from = new Map();
  const stars = [];
  const imported = new Map();
  const again = [];
  let plain = true;
  const bound = (name) =>
    ts.isIdentifier(name) ? [name.text] : name.elements.flatMap((e) => (e.name ? bound(e.name) : []));
  for (const s of source.statements) {
    if (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) continue;
    if (ts.isImportDeclaration(s)) {
      const clause = s.importClause;
      if (clause?.isTypeOnly) continue;
      const to = at(s.moduleSpecifier.text);
      if (!clause || to === null) plain = false;
      if (!clause) continue;
      const names = clause.namedBindings;
      if (clause.name) imported.set(clause.name.text, [to, "default"]);
      if (names && ts.isNamespaceImport(names)) imported.set(names.name.text, [to, ALL]);
      else
        for (const e of names?.elements ?? [])
          if (!e.isTypeOnly) imported.set(e.name.text, [to, (e.propertyName ?? e.name).text]);
    } else if (ts.isExportDeclaration(s)) {
      if (s.isTypeOnly) continue;
      const to = s.moduleSpecifier ? at(s.moduleSpecifier.text) : undefined;
      if (to === null) plain = false;
      const clause = s.exportClause;
      if (!clause) {
        // A dependency's names aren't read here: one taken through it is unsure.
        if (to !== null) stars.push(to);
      } else if (ts.isNamespaceExport(clause)) from.set(clause.name.text, [to, ALL]);
      else
        for (const e of clause.elements) {
          const name = (e.propertyName ?? e.name).text;
          if (e.isTypeOnly) continue;
          if (to === undefined) again.push([e.name.text, name]);
          else from.set(e.name.text, [to, name]);
        }
    } else {
      plain = false;
      const modifiers = s.modifiers?.map((m) => m.kind) ?? [];
      if (ts.isExportAssignment(s) || modifiers.includes(ts.SyntaxKind.DefaultKeyword)) own.add("default");
      else if (modifiers.includes(ts.SyntaxKind.ExportKeyword)) {
        if (ts.isVariableStatement(s))
          for (const d of s.declarationList.declarations) for (const n of bound(d.name)) own.add(n);
        else if (s.name) own.add(s.name.text);
      }
    }
  }
  const taken = new Set(again.map(([, local]) => local));
  if ([...imported.keys()].some((name) => !taken.has(name))) plain = false;
  for (const [name, local] of again) {
    const source = imported.get(local);
    if (source) from.set(name, source);
    else own.add(name);
  }
  return { own, from, stars, plain };
};

/**
 * The module graph of the repo, or of the repo with other texts in place of some files
 * (`texts`, null for one that isn't there). `parsed` keeps the working tree's modules
 * parsed, shared between graphs.
 * @param {string} root
 * @param {Map<string, any>} parsed
 * @param {ReadonlyMap<string, string | null>} [texts]
 */
const indexGraph = async (root, parsed, texts = new Map()) => {
  const ts = await typescript();
  const isThere = (/** @type {string} */ p) =>
    texts.has(p) ? texts.get(p) !== null : existsSync(join(root, p)) && statSync(join(root, p)).isFile();
  const resolve = resolver(root, isThere);
  const syntax = (file) => {
    const text = texts.get(file);
    const known = text === undefined && parsed.get(file);
    if (known) return known;
    const { deps, strings, source } = parse(ts, file, text ?? readFileSync(join(root, file), "utf8"));
    const made = { imports: deps, strings, source, acts: effects(ts, source) };
    if (text === undefined) parsed.set(file, made);
    return made;
  };
  const modules = new Map();
  const read = (/** @type {string} */ file) => {
    let m = modules.get(file);
    if (!m) {
      const { imports, strings, source, acts } = syntax(file);
      const at = (spec) => resolve(file, spec);
      const loads = imports.map((d) => ({ file: at(d.spec), spec: d.spec, names: d.names }));
      const deps = loads.filter((d) => d.file !== null);
      m = { ...exportsOf(ts, source, at), loads, deps, strings, acts };
      modules.set(file, m);
    }
    return m;
  };
  /** Every module the entries load, each index followed whole. */
  const loaded = (/** @type {readonly string[]} */ entries) => {
    const seen = new Set();
    const queue = [...entries];
    while (queue.length) {
      const file = /** @type {string} */ (queue.pop());
      if (seen.has(file)) continue;
      seen.add(file);
      for (const d of read(file).deps) queue.push(d.file);
    }
    return seen;
  };
  /** The modules in an import cycle (or between two): what's left once every end is taken off. */
  const cyclic = (/** @type {Set<string>} */ files) => {
    const left = new Set(files);
    for (const towards of [true, false]) {
      const edges = new Map([...files].map((f) => [f, new Set()]));
      for (const f of files)
        for (const d of read(f).deps) {
          if (towards) edges.get(f).add(d.file);
          else edges.get(d.file).add(f);
        }
      for (let size = -1; size !== left.size;) {
        size = left.size;
        for (const f of left) if (![...edges.get(f)].some((to) => left.has(to))) left.delete(f);
      }
    }
    return left;
  };
  const exporting = (file, name, seen = new Set()) => {
    if (seen.has(file)) return false;
    seen.add(file);
    const m = read(file);
    if (m.own.has(name) || m.from.has(name)) return true;
    return name !== "default" && m.stars.some((s) => exporting(s, name, seen));
  };
  // The modules behind each index's `export *` that have a name taken from it.
  const behind = new Map();
  return {
    isThere,
    read,
    loaded,
    cyclic,
    /**
     * The modules the entries reach, each index by the names taken; `special` ones are
     * reached by being loaded.
     * @param {readonly string[]} entries
     * @param {(file: string) => boolean} special
     */
    reached(entries, special) {
      const seen = new Set();
      const taken = new Set();
      const ran = new Set();
      /** @type {[string, string | undefined][]} */
      const queue = entries.map((f) => [f, ALL]);
      const take = (file, names) => {
        if (names === ALL) queue.push([file, ALL]);
        else if (names.size === 0) queue.push([file, undefined]);
        else for (const n of names) queue.push([file, n]);
      };
      const run = (file) => {
        const stack = [file];
        while (stack.length) {
          const f = /** @type {string} */ (stack.pop());
          if (ran.has(f)) continue;
          ran.add(f);
          if (special(f)) queue.push([f, ALL]);
          for (const d of read(f).deps) stack.push(d.file);
        }
      };
      while (queue.length) {
        const [file, name] = /** @type {[string, string | undefined]} */ (queue.pop());
        const m = read(file);
        if (!m.plain || special(file)) {
          if (seen.has(file)) continue;
          seen.add(file);
          for (const d of m.deps) take(d.file, d.names);
          continue;
        }
        const key = `${file}\0${name ?? ""}`;
        if (taken.has(key)) continue;
        taken.add(key);
        seen.add(file);
        run(file);
        if (name === undefined) continue;
        if (name === ALL) for (const d of m.deps) queue.push([d.file, ALL]);
        else if (m.from.has(name)) queue.push(m.from.get(name));
        else {
          if (!behind.has(key))
            behind.set(
              key,
              m.stars.filter((s) => exporting(s, name)),
            );
          if (behind.get(key).length === 0) throw new Unsure(`no module behind ${file} exports ${name}`);
          for (const s of behind.get(key)) queue.push([s, name]);
        }
      }
      return seen;
    },
    /** The special modules and the dependencies the entries load, in the order they run. */
    order(/** @type {readonly string[]} */ entries, /** @type {(file: string) => boolean} */ special) {
      const seen = new Set();
      const ran = [];
      const load = (file) => {
        if (seen.has(file)) return;
        seen.add(file);
        for (const d of read(file).loads) {
          if (d.file !== null) load(d.file);
          else if (!seen.has(d.spec)) {
            seen.add(d.spec);
            ran.push(d.spec);
          }
        }
        if (special(file)) ran.push(file);
      };
      for (const e of entries) load(e);
      return ran.join("\n");
    },
  };
};

/** Whether a module uses files its imports don't name: another program's, or source read by path. */
const usesUnseen = ({ loads, strings }) => {
  const specs = loads.map((d) => d.spec.replace(/^node:/, ""));
  return (
    specs.some((s) => ["child_process", "worker_threads"].includes(s)) ||
    (specs.some((s) => /^fs(?:\/|$)/.test(s)) && [...strings].some((s) => /\.[cm]?[jt]sx?$/.test(s)))
  );
};

/**
 * The related integration tests the diff keeps: `{ kept }`, or `{ why }` when it can't be
 * sure (today's selection runs).
 * @param {object} diff
 * @param {readonly string[]} diff.changed the diff's paths from the root
 * @param {ReadonlyMap<string, string | null>} diff.before each followed path's text at BASE
 * @param {readonly string[]} diff.related the tests Vitest names for the diff
 * @param {readonly string[]} [diff.rest] the tests it names for the files not followed
 * @param {string} [root]
 */
export const narrowIndexTests = async ({ changed, before, related, rest = [] }, root = ".") => {
  try {
    const modules = new Set(changed.filter(followed));
    const parsed = new Map();
    const now = await indexGraph(root, parsed);
    const then = await indexGraph(root, parsed, before);
    const setup = setupFiles(await typescript(), root);
    const apart = new Set(rest);
    const tests = related.filter((t) => !apart.has(t));
    const loads = new Map(tests.map((t) => [t, now.loaded([t, ...setup])]));
    for (const [t, files] of loads)
      if (![...modules].some((f) => files.has(f)))
        throw new Unsure(`Vitest names ${t}, which the module graph doesn't reach from the diff`);
    // A test the diff adds isn't in the graph as it was: it is kept by being changed.
    const old = tests.filter((t) => !modules.has(t));
    const cycles = new Set([
      ...now.cyclic(now.loaded([...tests, ...setup])),
      ...then.cyclic(then.loaded([...old, ...setup])),
    ]);
    const known = new Map();
    const special = (/** @type {string} */ f) => {
      if (!known.has(f))
        known.set(f, cycles.has(f) || [now, then].some((g) => g.isThere(f) && g.read(f).acts));
      return known.get(f);
    };
    const kept = new Set(related.filter((t) => apart.has(t) || modules.has(t)));
    for (const t of old) {
      const entries = [t, ...setup];
      const order = [...setup, t];
      const reached = now.reached(entries, special);
      if (
        [...reached].some((f) => modules.has(f) || (!setup.includes(f) && usesUnseen(now.read(f)))) ||
        [...then.reached(entries, special)].some((f) => modules.has(f)) ||
        now.order(order, special) !== then.order(order, special)
      )
        kept.add(t);
    }
    for (const f of modules) {
      const loading = tests.filter((t) => loads.get(t)?.has(f));
      if (loading[0] && !loading.some((t) => kept.has(t))) kept.add(loading[0]);
    }
    return { kept: related.filter((t) => kept.has(t)) };
  } catch (e) {
    if (e instanceof Unsure) return { why: `the module graph can't be sure: ${e.message}` };
    throw e;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lines = (/** @type {string} */ text) => text.split("\n").filter(Boolean);
  const changed = lines(readFileSync(0, "utf8"));
  const [base = "", relatedList = "", restList = ""] = process.argv.slice(2);
  if (base === "--probe") process.exit(indexDiff(changed) ? 0 : 1);
  if (base === "--rest") {
    for (const f of changed) if (!followed(f)) console.log(f);
    process.exit(0);
  }
  const related = lines(readFileSync(relatedList, "utf8"));
  const rest = lines(readFileSync(restList, "utf8"));
  const before = baseTexts(base, changed.filter(followed));
  const result = await narrowIndexTests({ changed, before, related, rest });
  if ("why" in result) console.log(`whole ${result.why}`);
  else {
    console.log(`narrowed ${result.kept.length} ${related.length}`);
    for (const t of result.kept) console.log(t);
  }
}
