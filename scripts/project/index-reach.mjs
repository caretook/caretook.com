// Which integration tests a change to modules under packages/ can reach, by the module
// graph, when an index file is followed by the names its importer takes (check-body.sh
// narrows a slice or quick check's related integration tests to them). `vitest --changed`
// follows every import whole, and tests and services import through the package indexes,
// so one service or rules module picks nearly every integration test.
//
// The rule. An index is a module of nothing but imports it exports again, `export … from`
// and types: it runs nothing of its own. A name taken from one reaches the module behind
// that name, through as many indexes as there are. Every other module is followed whole.
// A namespace (`import * as tagService`, or a name an index sends to one) that a module
// reads only as `tagService.tag` takes those members alone (memberReads).
// What an index loads beside the names taken runs too, so a module that can do something
// when it loads (`effects`: a statement, an assignment or a call that isn't a known
// schema builder or collection), or that is in an import cycle (it may read a module not
// run yet), is reached by every test that loads it, and followed.
// A changed module counts as reached only by the names that reach its change:
//   - an index, both before and after: a name it now sends elsewhere than at BASE (an
//     added `export *` reaches only the names behind it);
//   - any other module: an export whose declaration changed or moved among the others,
//     or uses (in its body too) a declaration, import or export the change reaches
//     (changedNames). A change it can't tell apart from loading the module reaches every
//     test that loads it: a statement that declares nothing, changed or moved, a
//     declaration the change reaches that acts as it loads, a changed load for effect,
//     an `export *`, a cycle, a module added or deleted. A name taken that the module doesn't declare is unsure.
// A test is kept when:
//   - Vitest names it for the rest of the diff (REST_LIST);
//   - or the walk from it and the integration setup files reaches a changed module's
//     change, now or as the code was at BASE (an effect, an import or an export the change
//     took away);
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
import { PACKAGE_CODE, baseTexts, nodeCode } from "./same-code.mjs";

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

/** Whether a top-level statement of a module can do something when it loads beyond defining its own names. */
const actor = (ts, source) => {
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
  return (/** @type {any} */ s) => {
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
  };
};

/** Whether a module can do something when it loads beyond defining its own names. */
const effects = (ts, source) => source.statements.some(actor(ts, source));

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
 * A module that isn't an index, as units the change can be told apart by: each top-level
 * declaration (keyed by the names it declares, a statement that declares none by its
 * place among those), with its code, the names it uses and whether it acts as it loads;
 * the import bindings; what it loads for effect alone; and each exported name's local
 * (types too, so a name taken is always tied). Null when it can't be split: an
 * `export *`, a namespace, `export =` or `import x = require()`.
 */
const unitsOf = (ts, source) => {
  const acts = actor(ts, source);
  const imports = new Map();
  const loads = [];
  const exported = new Map();
  const units = new Map();
  let nameless = 0;
  for (const s of source.statements) {
    if (ts.isImportDeclaration(s)) {
      const spec = s.moduleSpecifier.text;
      const c = s.importClause;
      if (!c) loads.push(spec);
      else if (!c.isTypeOnly) {
        if (c.name) imports.set(c.name.text, `${spec}\0default`);
        const b = c.namedBindings;
        if (b && ts.isNamespaceImport(b)) imports.set(b.name.text, `${spec}\0*`);
        else
          for (const e of b?.elements ?? [])
            if (!e.isTypeOnly) imports.set(e.name.text, `${spec}\0${(e.propertyName ?? e.name).text}`);
      }
      continue;
    }
    if (ts.isExportDeclaration(s)) {
      const clause = s.exportClause;
      const from = s.moduleSpecifier ? `from\0${s.moduleSpecifier.text}\0` : "local\0";
      if (!clause) return null;
      if (ts.isNamespaceExport(clause)) exported.set(clause.name.text, `${from}*`);
      else
        for (const e of clause.elements)
          exported.set(
            e.name.text,
            s.isTypeOnly || e.isTypeOnly ? "type" : `${from}${(e.propertyName ?? e.name).text}`,
          );
      continue;
    }
    if (
      ts.isModuleDeclaration(s) ||
      ts.isImportEqualsDeclaration(s) ||
      (ts.isExportAssignment(s) && s.isExportEquals)
    )
      return null;
    const modifiers = s.modifiers?.map((m) => m.kind) ?? [];
    /** @type {string[]} */
    let names = [];
    if (ts.isVariableStatement(s))
      names = s.declarationList.declarations.flatMap((d) => boundNames(ts, d.name));
    else if (ts.isExportAssignment(s)) names = ["default"];
    else if (s.name && ts.isIdentifier(s.name)) names = [s.name.text];
    else if (modifiers.includes(ts.SyntaxKind.DefaultKeyword)) names = ["default"];
    if (modifiers.includes(ts.SyntaxKind.ExportKeyword) || ts.isExportAssignment(s)) {
      if (modifiers.includes(ts.SyntaxKind.DefaultKeyword) || ts.isExportAssignment(s))
        exported.set("default", `local\0${names[0]}`);
      else for (const n of names) exported.set(n, `local\0${n}`);
    }
    const key = names.length > 0 ? names.join(",") : `\0${nameless++}`;
    const uses = new Set();
    const use = (node) => {
      if (ts.isIdentifier(node)) uses.add(node.text);
      ts.forEachChild(node, use);
    };
    use(s);
    const unit = units.get(key);
    // An overload, or a class and an interface of one name, is one unit.
    if (unit) unit.code += nodeCode(ts, source, s);
    units.set(key, {
      names,
      code: unit ? unit.code : nodeCode(ts, source, s),
      uses: unit ? new Set([...unit.uses, ...uses]) : uses,
      acts: (unit?.acts ?? false) || acts(s),
    });
  }
  return { imports, loads, exported, units };
};

/**
 * Which members of each imported binding a module reads, when it reads nothing else of
 * it: `import * as tagService` (or `import { tagService }`, a namespace an index sends
 * on) used only as `tagService.tag` takes `tag` alone. Keyed `spec\0name` (`spec\0*` for
 * a namespace import), the members read, or null when a binding is used any other way
 * (passed, spread, re-exported, indexed, an object key that spells it): it is taken
 * whole. Uses in types are erased and don't count. A module that calls `eval`, or loads
 * a spec some other way too (a default import, `import()`, `vi.mock`), takes it whole.
 */
const memberReads = (ts, source) => {
  const locals = new Map();
  const loose = new Set();
  for (const s of source.statements) {
    if (!ts.isImportDeclaration(s) || !s.importClause || s.importClause.isTypeOnly) continue;
    const spec = s.moduleSpecifier.text;
    const { name, namedBindings: bound } = s.importClause;
    if (name) loose.add(spec);
    if (bound && ts.isNamespaceImport(bound)) locals.set(bound.name.text, `${spec}\0*`);
    else
      for (const e of bound?.elements ?? [])
        if (!e.isTypeOnly) locals.set(e.name.text, `${spec}\0${(e.propertyName ?? e.name).text}`);
  }
  /** @type {Map<string, Set<string> | null>} */
  const reads = new Map([...locals.keys()].map((n) => [n, new Set()]));
  let whole = false;
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const arg = node.arguments[0];
      const spec = arg && ts.isStringLiteralLike(arg) ? arg.text : undefined;
      if (callee.kind === ts.SyntaxKind.ImportKeyword || ts.isPropertyAccessExpression(callee))
        if (spec !== undefined) loose.add(spec);
    }
    if (ts.isIdentifier(node)) {
      if (node.text === "eval") whole = true;
      const parent = node.parent;
      // A member's name (`x.tagService`) isn't a use of the binding.
      if (ts.isPropertyAccessExpression(parent) && parent.name === node) return;
      if (!reads.has(node.text)) return;
      const members = reads.get(node.text);
      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) members?.add(parent.name.text);
      else reads.set(node.text, null);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  /** @type {Map<string, Set<string> | null>} */
  const out = new Map();
  for (const [local, key] of locals) {
    const members = whole || loose.has(key.slice(0, key.indexOf("\0"))) ? null : reads.get(local);
    const had = out.get(key);
    out.set(key, had === undefined ? members : had && members && new Set([...had, ...members]));
  }
  return out;
};

/** The names a binding pattern declares. */
const boundNames = (ts, name) =>
  ts.isIdentifier(name) ? [name.text] : name.elements.flatMap((e) => (e.name ? boundNames(ts, e.name) : []));

/**
 * The declarations that moved: those outside a longest run the two orders keep in common.
 * Each pair of declarations whose order flipped has one of them here.
 * @param {readonly string[]} x the keys in both, in the order before
 * @param {readonly string[]} y the same keys, in the order after
 */
const movedKeys = (x, y) => {
  if (x.join("\n") === y.join("\n")) return new Set();
  // Longest common subsequence, by the table of the suffixes' lengths.
  const n = x.length;
  const m = y.length;
  const at = new Map(y.map((k, i) => [k, i]));
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i][j] = at.get(x[i]) === j ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const kept = new Set();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (at.get(x[i]) === j) {
      kept.add(x[i]);
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  return new Set(x.filter((k) => !kept.has(k)));
};

/**
 * Which names a module that isn't an index exports whose code the change reaches: a
 * declaration whose code changed or that moved among the others (a load-time read of a
 * name declared later is undefined or throws), or that uses (in its body too) a name the
 * change reaches, an import binding, or an export's local. `{ names, tied }` (tied: every
 * name it exports, before or after), or null when the change reaches whatever loads it:
 * a changed or moved statement that declares nothing, one the change reaches that acts
 * as it loads, a changed load for effect, `eval`, or a module unitsOf can't split.
 */
const changedNames = (ts, before, after) => {
  const [a, b] = [unitsOf(ts, before), unitsOf(ts, after)];
  if (!a || !b || a.loads.join("\n") !== b.loads.join("\n")) return null;
  const both = [...a.units.values(), ...b.units.values()];
  if (both.some((u) => u.uses.has("eval"))) return null;
  const reached = new Set();
  const moved = movedKeys(
    [...a.units.keys()].filter((k) => b.units.has(k)),
    [...b.units.keys()].filter((k) => a.units.has(k)),
  );
  for (const key of new Set([...a.units.keys(), ...b.units.keys()])) {
    const [u, v] = [a.units.get(key), b.units.get(key)];
    if (u?.code === v?.code && !moved.has(key)) continue;
    if (key.startsWith("\0")) return null;
    for (const n of [...(u?.names ?? []), ...(v?.names ?? [])]) reached.add(n);
  }
  for (const n of new Set([...a.imports.keys(), ...b.imports.keys()]))
    if (a.imports.get(n) !== b.imports.get(n)) reached.add(n);
  for (let size = -1; size !== reached.size;) {
    size = reached.size;
    for (const u of both)
      if (
        (u.names.length === 0 || !u.names.every((n) => reached.has(n))) &&
        [...u.uses].some((n) => reached.has(n))
      ) {
        if (u.names.length === 0) return null;
        for (const n of u.names) reached.add(n);
      }
  }
  if (both.some((u) => u.acts && u.names.some((n) => reached.has(n)))) return null;
  const names = new Set();
  const tied = new Set([...a.exported.keys(), ...b.exported.keys()]);
  for (const n of tied) {
    const [x, y] = [a.exported.get(n), b.exported.get(n)];
    if (x !== y || (x.startsWith("local\0") && reached.has(x.slice(6)))) names.add(n);
  }
  return { names, tied };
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
    const made = {
      imports: deps,
      strings,
      source,
      acts: effects(ts, source),
      members: memberReads(ts, source),
    };
    if (text === undefined) parsed.set(file, made);
    return made;
  };
  const modules = new Map();
  const read = (/** @type {string} */ file) => {
    let m = modules.get(file);
    if (!m) {
      const { imports, strings, source, acts, members } = syntax(file);
      const at = (spec) => resolve(file, spec);
      const loads = imports.map((d) => ({ file: at(d.spec), spec: d.spec, names: d.names }));
      const deps = loads.filter((d) => d.file !== null);
      m = { ...exportsOf(ts, source, at), loads, deps, strings, acts, source, members };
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
  const starred = (file, name) => {
    const key = `${file}\0${name}`;
    if (!behind.has(key))
      behind.set(
        key,
        read(file).stars.filter((s) => exporting(s, name)),
      );
    return behind.get(key);
  };
  return {
    isThere,
    read,
    loaded,
    cyclic,
    /** Where an index sends a name: the module and name behind it, or each `export *` that has it. */
    resolution(/** @type {string} */ file, /** @type {string} */ name) {
      const m = read(file);
      return JSON.stringify(m.from.has(name) ? m.from.get(name) : starred(file, name));
    },
    /**
     * The modules the entries reach, each index by the names taken; `special` ones are
     * reached by being loaded. Each with the names taken from it: ALL, a name, or LOADED
     * for a module only loaded.
     * @param {readonly string[]} entries
     * @param {(file: string) => boolean} special
     */
    reached(entries, special) {
      /** @type {Map<string, Set<string | undefined>>} */
      const seen = new Map();
      const taken = new Set();
      const ran = new Set();
      /** @type {[string, string | undefined, Set<string>?][]} */
      const queue = entries.map((f) => [f, ALL]);
      // A namespace taken with only some of its members read: those members alone.
      const takeMembers = (file, reads) => {
        if (reads.size === 0) queue.push([file, undefined]);
        else for (const n of reads) queue.push([file, n]);
      };
      const take = (/** @type {any} */ m, /** @type {any} */ d) => {
        const readsOf = (n) => (d.reexport ? null : (m.members.get(`${d.spec}\0${n}`) ?? null));
        if (d.names === ALL) {
          const reads = readsOf("*");
          if (reads) takeMembers(d.file, reads);
          else queue.push([d.file, ALL]);
        } else if (d.names.size === 0) queue.push([d.file, undefined]);
        else for (const n of d.names) queue.push([d.file, n, readsOf(n) ?? undefined]);
      };
      const note = (file, name) => {
        if (!seen.has(file)) seen.set(file, new Set());
        seen.get(file)?.add(name);
      };
      const run = (file) => {
        const stack = [file];
        while (stack.length) {
          const f = /** @type {string} */ (stack.pop());
          if (ran.has(f)) continue;
          ran.add(f);
          if (special(f)) queue.push([f, undefined]);
          for (const d of read(f).deps) stack.push(d.file);
        }
      };
      while (queue.length) {
        const [file, name, reads] = /** @type {[string, string | undefined, Set<string>?]} */ (queue.pop());
        const m = read(file);
        if (!m.plain || special(file)) {
          const first = !seen.has(file);
          note(file, name);
          if (!first) continue;
          for (const d of m.deps) take(m, d);
          continue;
        }
        const key = `${file}\0${name ?? ""}\0${reads ? [...reads].sort().join(",") : ALL}`;
        if (taken.has(key)) continue;
        taken.add(key);
        note(file, name);
        run(file);
        if (name === undefined) continue;
        if (name === ALL) for (const d of m.deps) queue.push([d.file, ALL]);
        else if (m.from.has(name)) {
          const [to, there] = m.from.get(name);
          if (reads && there === ALL) takeMembers(to, reads);
          else queue.push([to, there, reads]);
        } else {
          const stars = starred(file, name);
          if (stars.length === 0) throw new Unsure(`no module behind ${file} exports ${name}`);
          for (const s of stars) queue.push([s, name, reads]);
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
    const ts = await typescript();
    const judged = new Map();
    /** What of a changed module the change reaches: ALL, or the names it exports that it reaches. */
    const reachOf = (/** @type {string} */ f) => {
      if (!judged.has(f)) {
        let what = ALL;
        if (!cycles.has(f) && now.isThere(f) && then.isThere(f)) {
          const [x, y] = [then.read(f), now.read(f)];
          if (x.plain && y.plain) what = { index: true };
          else if (!x.plain && !y.plain) what = changedNames(ts, x.source, y.source) ?? ALL;
        }
        judged.set(f, what);
      }
      return judged.get(f);
    };
    /** Whether taking `names` from the changed module `f` reaches its change. */
    const touches = (/** @type {string} */ f, /** @type {Set<string | undefined>} */ names) => {
      const what = reachOf(f);
      if (what === ALL) return true;
      return [...names].some((n) => {
        if (n === undefined) return false;
        if (n === ALL) return what.index || what.names.size > 0;
        if (what.index) return now.resolution(f, n) !== then.resolution(f, n);
        if (!what.tied.has(n)) throw new Unsure(`${f} doesn't declare the ${n} taken from it`);
        return what.names.has(n);
      });
    };
    const kept = new Set(related.filter((t) => apart.has(t) || modules.has(t)));
    for (const t of old) {
      const entries = [t, ...setup];
      const order = [...setup, t];
      const reached = now.reached(entries, special);
      const changes = (/** @type {Map<string, Set<string | undefined>>} */ files) =>
        [...files].some(([f, names]) => modules.has(f) && touches(f, names));
      if (
        changes(reached) ||
        [...reached.keys()].some((f) => !setup.includes(f) && usesUnseen(now.read(f))) ||
        changes(then.reached(entries, special)) ||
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
