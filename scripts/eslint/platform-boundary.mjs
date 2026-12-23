// @ts-check
// `caretook/platform-boundary`: platform code imports no product, one product imports no other, and shared
// plumbing imports neither side (platform-map.mjs says which side a file is on, and who may
// import whom). Every import form counts, type-only ones too, and a name is followed through
// index files to the file declaring it.
//
// What broke the rule when it came in is listed by name in platform-crossings.json
// (importer → declaring file → names). The list only gets shorter: a crossing not on it fails
// lint, and so does an entry the file no longer has.
//   node scripts/eslint/platform-boundary.mjs                     takes off entries no longer true
//   node scripts/eslint/platform-boundary.mjs --move <from> <to>  carries a moved file's entries
//   node scripts/eslint/platform-boundary.mjs --seed              writes the list where there is none
// The rules in words: docs/domain/platform.md. Tests: platformBoundary.test.mjs.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isChecked, isSource, mayImport, sideOf } from "./platform-map.mjs";
import { repoPath } from "./role-guard.mjs";

/** @typedef {import("eslint").Rule.RuleModule} RuleModule */
/** An importer's names, by the file declaring them; `*` is a module taken whole. */
/** @typedef {Record<string, string[]>} Targets */
/** @typedef {Record<string, Targets>} Crossings */
/** @typedef {{ from: string; to: string; name: string }} Entry */
/** @typedef {{ to: string; name: string; node: ts.Node }} Found */
/** @typedef {{ sideOf: (path: string) => string; repoPath: (filename: string) => string }} Sides */

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const COMMAND = "node scripts/eslint/platform-boundary.mjs";

/** The list of today's crossings, from the repo root. */
export const CROSSINGS_PATH = "scripts/eslint/platform-crossings.json";
const CROSSINGS_FILE = resolve(ROOT, CROSSINGS_PATH);

/** @returns {Crossings} */
export const loadCrossings = () =>
  existsSync(CROSSINGS_FILE)
    ? /** @type {Crossings} */ (JSON.parse(readFileSync(CROSSINGS_FILE, "utf8")))
    : {};

/**
 * The crossings a file has: each import of a name declared on a side it may not use.
 * @param {ts.TypeChecker} checker
 * @param {ts.SourceFile} sourceFile
 * @param {Sides} sides
 * @returns {Found[]}
 */
export function findCrossings(checker, sourceFile, { sideOf, repoPath }) {
  const side = sideOf(repoPath(sourceFile.fileName));
  /** @type {Found[]} */
  const found = [];

  /** The repo path of a declaration's file when this file may not import it. */
  const refused = (/** @type {ts.Declaration | undefined} */ declaration) => {
    if (!declaration) return undefined;
    const path = repoPath(declaration.getSourceFile().fileName);
    return isSource(path) && !mayImport(side, sideOf(path)) ? path : undefined;
  };

  const followed = (/** @type {ts.Symbol} */ symbol) =>
    symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

  const moduleFile = (/** @type {ts.Symbol} */ symbol) => symbol.declarations?.find(ts.isSourceFile);

  /** Whether an assembly module hands on a name this file may not import. */
  const handsOn = (/** @type {ts.Symbol} */ module, /** @type {Set<ts.Symbol>} */ seen) => {
    if (seen.has(module)) return false;
    seen.add(module);
    return checker.getExportsOfModule(module).some((exported) => {
      const symbol = followed(exported);
      if (refused(symbol.declarations?.[0])) return true;
      return moduleFile(symbol) !== undefined && handsOn(symbol, seen);
    });
  };

  /** A module taken whole: it counts itself, and an assembly one by what it hands on. */
  const whole = (/** @type {ts.Symbol | undefined} */ module, /** @type {ts.Node} */ node) => {
    const file = module && moduleFile(module);
    if (!file) return;
    const path = repoPath(file.fileName);
    if (!isSource(path)) return;
    const crosses = sideOf(path) === "assembly" ? handsOn(module, new Set()) : refused(file) !== undefined;
    if (crosses) found.push({ to: path, name: "*", node });
  };

  const named = (
    /** @type {ts.Symbol | undefined} */ local,
    /** @type {string} */ name,
    /** @type {ts.Node} */ node,
  ) => {
    if (!local) return;
    const symbol = followed(local);
    // A namespace an index file exports by name (`export * as x from`).
    if (moduleFile(symbol)) return whole(symbol, node);
    const to = refused(symbol.declarations?.[0]);
    if (to) found.push({ to, name, node });
  };

  const at = (/** @type {ts.Node} */ node) => checker.getSymbolAtLocation(node);

  const visit = (/** @type {ts.Node} */ node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const bindings = clause?.namedBindings;
      if (!clause || (bindings && ts.isNamespaceImport(bindings)))
        whole(at(node.moduleSpecifier), bindings ?? node);
      if (clause?.name) named(at(clause.name), "default", clause.name);
      if (bindings && ts.isNamedImports(bindings))
        for (const element of bindings.elements)
          named(at(element.name), (element.propertyName ?? element.name).text, element);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const element of node.exportClause.elements)
          named(at(element.name), (element.propertyName ?? element.name).text, element);
      } else whole(at(node.moduleSpecifier), node);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      whole(at(node.moduleReference.expression), node);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [specifier] = node.arguments;
      if (specifier && ts.isStringLiteralLike(specifier)) whole(at(specifier), node);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      let first = node.qualifier;
      while (first && ts.isQualifiedName(first)) first = first.left;
      if (first) named(at(first), first.text, node);
      else whole(at(node.argument.literal), node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

const has = (
  /** @type {Crossings} */ crossings,
  /** @type {string} */ from,
  /** @type {string} */ to,
  /** @type {string} */ name,
) => crossings[from]?.[to]?.includes(name) ?? false;

/** A side as a message says it. */
const sideName = (/** @type {string} */ side) =>
  side === "platform" || side === "shared" || side === "assembly" ? side : `product "${side}"`;

/**
 * The rule, for a map and a list.
 * @param {Partial<Sides> & { sideOf: Sides["sideOf"]; crossings: Crossings; isChecked?: (path: string) => boolean }} options
 * @returns {RuleModule}
 */
export function platformBoundary({
  sideOf,
  crossings,
  repoPath: pathOf = repoPath,
  isChecked: checked = isChecked,
}) {
  return {
    meta: {
      type: "problem",
      docs: {
        description: "Platform, shared and product code import only what they may (platform-map.mjs).",
      },
      schema: [],
      messages: {
        crossing:
          "{{ from }} ({{ fromSide }}) may not import `{{ name }}` from {{ to }} ({{ toSide }}). Move the code to its side, or have the caller pass it in: docs/domain/platform.md.",
        stale: `{{ from }} no longer imports \`{{ name }}\` from {{ to }}: take it off the list with \`${COMMAND}\`.`,
      },
    },
    create(context) {
      const services = /** @type {any} */ (context.sourceCode.parserServices);
      /** @type {ts.Program | undefined} */
      const program = services?.program;
      const from = pathOf(context.filename);
      if (!program || !checked(from)) return {};
      return {
        "Program:exit"(node) {
          const sourceFile = /** @type {ts.SourceFile} */ (services.esTreeNodeToTSNodeMap.get(node));
          const found = findCrossings(program.getTypeChecker(), sourceFile, { sideOf, repoPath: pathOf });
          for (const { to, name, node: at } of found) {
            if (has(crossings, from, to, name)) continue;
            context.report({
              loc: {
                start: context.sourceCode.getLocFromIndex(at.getStart(sourceFile)),
                end: context.sourceCode.getLocFromIndex(at.getEnd()),
              },
              messageId: "crossing",
              data: { from, fromSide: sideName(sideOf(from)), name, to, toSide: sideName(sideOf(to)) },
            });
          }
          for (const { to, name } of entriesOf({ [from]: crossings[from] ?? {} }))
            if (!found.some((f) => f.to === to && f.name === name))
              context.report({ loc: { line: 1, column: 0 }, messageId: "stale", data: { from, to, name } });
        },
      };
    },
  };
}

/**
 * The list as single entries.
 * @param {Crossings} crossings
 * @returns {Entry[]}
 */
export const entriesOf = (crossings) =>
  Object.entries(crossings).flatMap(([from, targets]) =>
    Object.entries(targets).flatMap(([to, names]) => names.map((name) => ({ from, to, name }))),
  );

const byText = (/** @type {string} */ a, /** @type {string} */ b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Entries as the list: sorted, each once.
 * @param {Entry[]} entries
 * @returns {Crossings}
 */
export function listOf(entries) {
  /** @type {Crossings} */
  const list = {};
  const sorted = [...entries].sort(
    (a, b) => byText(a.from, b.from) || byText(a.to, b.to) || byText(a.name, b.name),
  );
  for (const { from, to, name } of sorted) {
    const names = ((list[from] ??= {})[to] ??= []);
    if (!names.includes(name)) names.push(name);
  }
  return list;
}

/**
 * The list without the entries no longer found. It never adds one.
 * @param {Crossings} listed
 * @param {Crossings} found
 */
export const pruneCrossings = (listed, found) =>
  listOf(entriesOf(listed).filter(({ from, to, name }) => has(found, from, to, name)));

/**
 * The list with a file's path changed, as importer and as declaring file; where the new path has
 * entries of its own, the two merge.
 * @param {Crossings} listed
 * @param {string} from
 * @param {string} to
 */
export function moveCrossings(listed, from, to) {
  const moved = (/** @type {string} */ path) => (path === from ? to : path);
  return listOf(entriesOf(listed).map((e) => ({ from: moved(e.from), to: moved(e.to), name: e.name })));
}

/** Whether a new entry can be an old one moved or renamed. */
function isSuccessor(/** @type {Entry} */ now, /** @type {Entry} */ gone) {
  const sameFrom = now.from === gone.from;
  const sameTo = now.to === gone.to;
  if (sameFrom && sameTo) return true;
  return now.name === gone.name && (now.name !== "*" || sameFrom || sameTo);
}

/**
 * The entries that make the list grow since `base`: each new one that pairs with none that has
 * gone (a move or a rename pairs, one to one). Entries of a file whose side the map changed are
 * left out.
 * @param {Crossings} base
 * @param {Crossings} now
 * @param {(path: string) => boolean} changedSide
 * @returns {Entry[]}
 */
export function grownCrossings(base, now, changedSide) {
  const judged = (/** @type {Crossings} */ list, /** @type {Crossings} */ other) =>
    entriesOf(list).filter(
      ({ from, to, name }) => !has(other, from, to, name) && !changedSide(from) && !changedSide(to),
    );
  const added = judged(now, base);
  const gone = judged(base, now);
  /** The new entry each gone one is paired with. @type {Map<Entry, Entry>} */
  const pairs = new Map();
  // Augmenting paths: a pair already made is moved to another gone entry when that frees one.
  const pair = (/** @type {Entry} */ entry, /** @type {Set<Entry>} */ tried) => {
    for (const old of gone) {
      if (tried.has(old) || !isSuccessor(entry, old)) continue;
      tried.add(old);
      const holder = pairs.get(old);
      if (!holder || pair(holder, tried)) {
        pairs.set(old, entry);
        return true;
      }
    }
    return false;
  };
  return added.filter((entry) => !pair(entry, new Set()));
}

/** Every crossing in the repo, from the program type-aware lint uses. */
function findAll() {
  const config = ts.getParsedCommandLineOfConfigFile(
    resolve(ROOT, "tsconfig.eslint.json"),
    { noEmit: true },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
      },
    },
  );
  if (!config) throw new Error("tsconfig.eslint.json can't be read");
  const program = ts.createProgram(config.fileNames, config.options);
  const checker = program.getTypeChecker();
  /** @type {Entry[]} */
  const entries = [];
  for (const sourceFile of program.getSourceFiles()) {
    const from = repoPath(sourceFile.fileName);
    if (!isChecked(from)) continue;
    for (const { to, name } of findCrossings(checker, sourceFile, { sideOf, repoPath }))
      entries.push({ from, to, name });
  }
  return listOf(entries);
}

/** Writes the list as Prettier would, so that a later format changes nothing. */
async function save(/** @type {Crossings} */ crossings) {
  const { format, resolveConfig } = await import("prettier");
  const options = { ...(await resolveConfig(CROSSINGS_FILE)), filepath: CROSSINGS_FILE };
  writeFileSync(CROSSINGS_FILE, await format(JSON.stringify(crossings, null, 2), options));
}

const line = (/** @type {Entry} */ { from, to, name }) => `  ${from} → ${to}: ${name}`;

async function main(/** @type {string[]} */ args) {
  const [flag, ...paths] = args;
  if (flag === "--move") {
    const [from, to] = paths.map((path) => repoPath(resolve(path)));
    if (!from || !to || paths.length !== 2) {
      console.error("--move takes <from> <to>");
      return 2;
    }
    const listed = loadCrossings();
    if (!entriesOf(listed).some((entry) => entry.from === from || entry.to === from)) {
      console.error(`${from} has no entry`);
      return 1;
    }
    await save(moveCrossings(listed, from, to));
    console.log(`moved ${from}'s entries to ${to}`);
    return 0;
  }
  if (flag === "--seed" && paths.length === 0) {
    if (existsSync(CROSSINGS_FILE)) {
      console.error(`refused: ${CROSSINGS_PATH} exists, and it only gets shorter`);
      return 1;
    }
    const found = findAll();
    await save(found);
    console.log(`${CROSSINGS_PATH}: ${Object.keys(found).length} files, ${entriesOf(found).length} names`);
    return 0;
  }
  if (flag) {
    console.error(`usage: ${COMMAND} [--move <from> <to> | --seed]`);
    return 2;
  }
  const listed = loadCrossings();
  const found = findAll();
  const kept = pruneCrossings(listed, found);
  const gone = entriesOf(listed).filter(({ from, to, name }) => !has(kept, from, to, name));
  if (gone.length > 0) {
    await save(kept);
    console.log(`taken off, no longer true:\n${gone.map(line).join("\n")}`);
  } else console.log("every entry is still true");
  const unlisted = entriesOf(found).filter(({ from, to, name }) => !has(listed, from, to, name));
  if (unlisted.length === 0) return 0;
  console.error(
    `not on the list, and not added (docs/domain/platform.md):\n${unlisted.map(line).join("\n")}`,
  );
  return 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
