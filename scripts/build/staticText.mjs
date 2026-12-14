// Which English text (the namespaces of packages/data/src/i18n/en/) a first load brings
// in, read from the web app's source, with no build: the static imports of
// apps/web/app followed from the files a group starts at. `pnpm build:budget`
// measures the real chunks; this takes under a second, so a unit test can hold
// budget.json's `textIn` on any tree, a merge of two branches that each kept
// to it included.
//
// Only the app's own files are followed. The packages' indexes re-export
// modules the bundler then drops, so text a package file imports is left to
// the build. `import()` and type-only imports bring nothing in.

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import ts from "typescript";

const APP = "apps/web/app";
const CATALOGS = "@caretook/data/i18n";

/** The files each group starts at: those before it load first (manifest.mjs's groups). */
export const GROUP_FILES = {
  entry: ["entry.client.tsx"],
  root: ["entry.client.tsx", "root.tsx"],
  app: ["entry.client.tsx", "root.tsx", "routes/app/layout/route.tsx"],
};

/** A file's static imports and re-exports that load code: `{ spec, names }`. */
function staticImports(file) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  return source.statements.flatMap((s) => {
    if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier) return [];
    const clause = ts.isImportDeclaration(s) ? s.importClause : s;
    if (clause?.isTypeOnly) return [];
    const bound = ts.isImportDeclaration(s) ? s.importClause?.namedBindings : s.exportClause;
    const names = (bound?.elements ?? []).filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
    return [{ spec: s.moduleSpecifier.text, names }];
  });
}

/** The app file a specifier names, else null (a package, an asset). */
function appFile(root, from, spec) {
  const base = spec.startsWith("~/") ? join(root, APP, spec.slice(2)) : join(dirname(from), spec);
  if (!/^(~|\.\.?)(\/|$)/.test(spec)) return null;
  const tries = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")];
  const found = tries.find((f) => /\.tsx?$/.test(f) && existsSync(f) && statSync(f).isFile());
  return found ?? null;
}

/**
 * The namespaces reached from `files` (under apps/web/app), each with the
 * imports that lead to it, from the starting file to the one that names it.
 * @returns {Map<string, string[]>}
 */
export function staticText(root, files) {
  const isNamespace = (name) => existsSync(join(root, "packages/data/src/i18n/en", `${name}.ts`));
  const found = new Map();
  const queue = files.map((f) => join(root, APP, f));
  const from = new Map(queue.map((f) => [f, null]));
  const path = (file) => (file ? [...path(from.get(file)), relative(join(root, APP), file)] : []);
  for (const file of queue) {
    for (const { spec, names } of staticImports(file)) {
      if (spec === CATALOGS) {
        for (const name of names) if (isNamespace(name) && !found.has(name)) found.set(name, path(file));
        continue;
      }
      const next = appFile(root, file, spec);
      if (!next || from.has(next)) continue;
      from.set(next, file);
      queue.push(next);
    }
  }
  return found;
}
