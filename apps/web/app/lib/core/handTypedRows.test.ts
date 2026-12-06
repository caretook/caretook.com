import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// A raw query's row is typed from the device schema: `DeviceRow<typeof table, "a" | "b">`, adjusted by `Filled`
// and `Loose`, with `& { … }` for aliased and computed columns, or `Computed<{ … }>` when it has only those. A
// row typed by hand drifts from its table unseen, so a reader's type argument may not be one. `Filled` and
// `Loose` count by the row they wrap, and only the shared ones; `Pick` and `Omit` by theirs, by name alone. A
// reader's type that can't be resolved in the app's own source (a package's type, a `Record`, a type computed
// from a function) fails too, named by its file and its text: name its table, or wrap it in `Computed`.

/** The functions whose type argument is a raw query's row. */
const READERS = [
  "readRows",
  "useLiveQuery",
  "watchLiveQuery",
  "useLiveRows",
  "useRememberedQuery",
  "watch",
  "getAll",
  "getOptional",
  "get",
];

/** The types a row is derived with, by the module (under app/) that declares them. */
const ROW_TYPES = new Map([
  ["DeviceRow", "lib/sync/schema"],
  ["Filled", "lib/sync/deviceRow"],
  ["Loose", "lib/sync/deviceRow"],
  ["Computed", "lib/sync/deviceRow"],
]);

/** Sources by their path under app/. */
type Files = Record<string, string>;

/**
 * What a type is as a row: derived from the schema, typed by hand (with the names to list it under), or
 * unknown (it can't be resolved in the app's own source).
 */
type Verdict = { kind: "derived" } | { kind: "unknown" } | { kind: "hand"; at: string[] };

const DERIVED: Verdict = { kind: "derived" };
const UNKNOWN: Verdict = { kind: "unknown" };

/** The statements a node holds directly, if it's a file or a block. */
const statementsOf = (node: ts.Node): readonly ts.Statement[] =>
  ts.isSourceFile(node) || ts.isBlock(node) ? node.statements : [];

/**
 * What's wrong: each row type typed by hand, named by its declaring file and name or its reader's file and
 * `inline`, and each reader's type that can't be resolved, named by its reader's file and the type's text.
 */
const rowFailures = (files: Files): string[] => {
  const parsed = new Map<string, ts.SourceFile>();
  const parse = (path: string): ts.SourceFile => {
    const kept = parsed.get(path);
    if (kept) return kept;
    const file = ts.createSourceFile(path, files[path]!, ts.ScriptTarget.Latest, true);
    parsed.set(path, file);
    return file;
  };

  /** The module a specifier names, without its extension, or null for a package. */
  const moduleOf = (specifier: ts.Expression, from: string): string | null => {
    if (!ts.isStringLiteral(specifier)) return null;
    const { text } = specifier;
    const path = text.startsWith("~/")
      ? text.slice(2)
      : text.startsWith("./") || text.startsWith("../")
        ? posix.join(posix.dirname(from), text)
        : null;
    return path && path.replace(/\.(js|tsx?)$/, "");
  };

  /** A name another module exports, as a row. */
  const judgeExport = (module: string, name: string, seen: string[]): Verdict => {
    if (ROW_TYPES.get(name) === module) return DERIVED;
    const path = [`${module}.ts`, `${module}.tsx`, `${module}/index.ts`, `${module}/index.tsx`].find((p) =>
      Object.hasOwn(files, p),
    );
    return path ? judgeName(name, parse(path), seen) : UNKNOWN;
  };

  /** A type's name, as a row, looked up outward from where it's used, then through imports and re-exports. */
  const judgeName = (name: string, use: ts.Node, seen: string[]): Verdict => {
    const file = use.getSourceFile();
    const path = file.fileName;
    for (let around = use; ; around = around.parent) {
      if (ts.isFunctionLike(around) && around.typeParameters?.some((p) => p.name.text === name))
        return DERIVED;
      const declaration = statementsOf(around).find(
        (s) => (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) && s.name.text === name,
      );
      if (declaration) {
        const at = `${path} ${name}`;
        // A type that refers to itself.
        if (seen.includes(at)) return UNKNOWN;
        return ts.isTypeAliasDeclaration(declaration)
          ? judge(declaration.type, at, [...seen, at])
          : { kind: "hand", at: [at] };
      }
      if (ts.isSourceFile(around)) break;
    }
    const link = `${path} ${name} linked`;
    if (seen.includes(link)) return UNKNOWN;
    for (const statement of file.statements) {
      if (ts.isImportDeclaration(statement)) {
        const bindings = statement.importClause?.namedBindings;
        if (!bindings || !ts.isNamedImports(bindings)) continue;
        const found = bindings.elements.find((e) => e.name.text === name);
        if (!found) continue;
        const module = moduleOf(statement.moduleSpecifier, path);
        return module
          ? judgeExport(module, (found.propertyName ?? found.name).text, [...seen, link])
          : UNKNOWN;
      }
    }
    for (const statement of file.statements) {
      if (!ts.isExportDeclaration(statement)) continue;
      const module = statement.moduleSpecifier && moduleOf(statement.moduleSpecifier, path);
      if (!statement.exportClause) {
        const verdict = module ? judgeExport(module, name, [...seen, link]) : UNKNOWN;
        if (verdict.kind !== "unknown") return verdict;
      } else if (ts.isNamedExports(statement.exportClause)) {
        const found = statement.exportClause.elements.find((e) => e.name.text === name);
        const original = found && (found.propertyName ?? found.name).text;
        if (!original) continue;
        if (module) return judgeExport(module, original, [...seen, link]);
        return statement.moduleSpecifier ? UNKNOWN : judgeName(original, file, [...seen, link]);
      }
    }
    return UNKNOWN;
  };

  /** A type as a row; `at` is what a literal in it is listed under. */
  const judge = (type: ts.TypeNode, at: string, seen: string[]): Verdict => {
    if (ts.isParenthesizedTypeNode(type)) return judge(type.type, at, seen);
    if (ts.isTypeLiteralNode(type)) return { kind: "hand", at: [at] };
    // An intersection's literals are its extra columns; every other part must be derived, as in a union.
    if (ts.isIntersectionTypeNode(type)) {
      const parts = type.types
        .filter((part) => !ts.isTypeLiteralNode(part))
        .map((part) => judge(part, at, seen));
      if (!parts.some((part) => part.kind === "derived")) return { kind: "hand", at: [at] };
      const hand = parts.flatMap((part) => (part.kind === "hand" ? part.at : []));
      if (hand.length > 0) return { kind: "hand", at: hand };
      return parts.every((part) => part.kind === "derived") ? DERIVED : UNKNOWN;
    }
    if (ts.isUnionTypeNode(type)) {
      const parts = type.types.map((part) => judge(part, at, seen));
      const hand = parts.flatMap((part) => (part.kind === "hand" ? part.at : []));
      if (hand.length > 0) return { kind: "hand", at: hand };
      return parts.every((part) => part.kind === "derived") ? DERIVED : UNKNOWN;
    }
    if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return UNKNOWN;
    const name = type.typeName.text;
    const [first] = type.typeArguments ?? [];
    if ((name === "Pick" || name === "Omit") && first) return judge(first, at, seen);
    // `Filled` and `Loose` adjust the row in their first argument: derived only when it is.
    if ((name === "Filled" || name === "Loose") && first && judgeName(name, type, seen).kind === "derived")
      return judge(first, at, seen);
    return judgeName(name, type, seen);
  };

  const hand = new Set<string>();
  const unknown = new Set<string>();
  const readerCall = new RegExp(`\\b(${READERS.join("|")})\\s*(\\?\\.)?\\s*<`);
  for (const [path, source] of Object.entries(files)) {
    if (!readerCall.test(source)) continue;
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && node.typeArguments?.[0]) {
        const { expression } = node;
        const called = ts.isPropertyAccessExpression(expression) ? expression.name : expression;
        if (ts.isIdentifier(called) && READERS.includes(called.text)) {
          const [type] = node.typeArguments;
          const verdict = judge(type, `${path} inline`, []);
          if (verdict.kind === "hand") for (const name of verdict.at) hand.add(name);
          if (verdict.kind === "unknown") unknown.add(`${path} ${type.getText()}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(path));
  }
  return [
    ...[...hand].sort().map((name) => `${name}: derive it from the device schema`),
    ...[...unknown]
      .sort()
      .map((name) => `${name}: can't tell what it is, so name its table or wrap it in Computed`),
  ];
};

const app = new URL("../../", import.meta.url);

/** Every TypeScript module under app/ but tests and their worlds. */
const appFiles = (): Files =>
  Object.fromEntries(
    readdirSync(app, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/World\.tsx?$/.test(f))
      .map((f): [string, string] => [f, readFileSync(new URL(f, app), "utf8")])
      .filter(([, source]) => !/from "vitest"/.test(source)),
  );

/** Fixture files beside the row types' imports. */
const READING = "lib/area/area.sync.ts";
const IMPORTS = `import type { Computed, Filled, Loose } from "~/lib/sync/deviceRow";
import type { DeviceRow, todos } from "../sync/schema";
`;
/** What fails, by name: a failure is cut at its last colon, since a type's text can hold one. */
const reading = (source: string, others: Files = {}) =>
  rowFailures({ [READING]: IMPORTS + source, ...others }).map((f) => f.slice(0, f.lastIndexOf(": ")));

describe("a raw query's row", () => {
  it("is derived from the device schema, in every reader in the app", () => {
    const files = appFiles();
    expect(Object.values(files).some((source) => source.includes("readRows<"))).toBe(true);
    expect(rowFailures(files)).toEqual([]);
  });

  it.each(READERS)("fails typed inline, read by %s", (reader) => {
    expect(reading(`${reader}<{ id: string }>(db, q);`)).toEqual([`${READING} inline`]);
    expect(reading(`const [row] = await tx.${reader}<{\n  id: string;\n}>(q);`)).toEqual([
      `${READING} inline`,
    ]);
  });

  it("is read through no other function", () => {
    expect(reading(`recall<{ id: string }>(key); useState<{ id: string }>(null); readRows(db, q);`)).toEqual(
      [],
    );
  });

  it.each([
    ["a type", "type Anything = { id: string };"],
    ["an interface", "interface Anything { id: string }"],
    ["a literal picked from", "type Anything = Pick<{ id: string }, 'id'>;"],
    ["an alias of a union with a literal", `type Anything = DeviceRow<typeof todos, "id"> | { id: string };`],
  ])("fails declared here as %s, whatever its name", (_, declaration) => {
    expect(reading(`${declaration}\nreadRows<Anything>(db, q);`)).toEqual([`${READING} Anything`]);
    expect(reading(`${declaration}\nreadRows<Omit<Anything, "a">>(db, q);`)).toEqual([`${READING} Anything`]);
  });

  it.each(["Filled", "Loose"])("fails as %s over a row typed by hand", (adjuster) => {
    expect(reading(`readRows<${adjuster}<{ id: string }, "id">>(db, q);`)).toEqual([`${READING} inline`]);
    expect(reading(`type Hand = { id: string };\nreadRows<${adjuster}<Hand, "id">>(db, q);`)).toEqual([
      `${READING} Hand`,
    ]);
  });

  it("fails declared in a function", () => {
    expect(reading(`const f = () => { type Row = { id: string }; return readRows<Row>(db, q); };`)).toEqual([
      `${READING} Row`,
    ]);
  });

  it.each([
    ["./other.sync", "lib/area/other.sync.ts", `import type { Hand } from "./other.sync";`, "Hand"],
    ["../", "lib/other/other.ts", `import { type Hand } from "../other/other";`, "Hand"],
    ["~/", "components/Other.tsx", `import type { Hand } from "~/components/Other";`, "Hand"],
    ["an index", "lib/other/index.ts", `import type { Hand } from "../other";`, "Hand"],
    ["an alias", "lib/area/other.ts", `import type { Hand as Row } from "./other";`, "Row"],
  ])("fails imported from %s", (_, path, imported, name) => {
    expect(
      reading(`${imported}\nreadRows<${name}>(db, q);`, { [path]: "export type Hand = { id: string };" }),
    ).toEqual([`${path} Hand`]);
  });

  it("fails through a chain of aliases and re-exports, named where it's declared", () => {
    const others = {
      "lib/a/a.ts": `import type { B as C } from "./b";\nexport type A = C;`,
      "lib/a/b.ts": `export type { Hand as B } from "./c";`,
      "lib/a/c.ts": "export interface Hand { id: string }",
    };
    expect(reading(`import type { A } from "~/lib/a/a";\nreadRows<A>(db, q);`, others)).toEqual([
      "lib/a/c.ts Hand",
    ]);
  });

  it.each([
    ["a device row", `DeviceRow<typeof todos, "id">`],
    ["a filled row", `Filled<DeviceRow<typeof todos, "id">, "id">`],
    ["a loose row", `Loose<DeviceRow<typeof todos, "id">, "id">`],
    ["computed columns", "Computed<{ uses: number }>"],
    ["a row and more columns", `DeviceRow<typeof todos, "id"> & { touched: number }`],
    ["columns picked from a row", `Pick<DeviceRow<typeof todos, "id">, "id">`],
    ["a row but some columns", `Omit<DeviceRow<typeof todos, "id">, "id">`],
    ["a union of rows", `DeviceRow<typeof todos, "id"> | DeviceRow<typeof todos, "title">`],
  ])("passes as %s", (_, type) => {
    const imported = `import type { FromPackage } from "@caretook/data/schema";`;
    expect(reading(`${imported}\nreadRows<${type}>(db, q);`)).toEqual([]);
    expect(reading(`${imported}\ntype Row = ${type};\nreadRows<Row>(db, q);`)).toEqual([]);
  });

  it("passes as a named row and more columns, or columns picked from one", () => {
    const others = { "lib/area/entry.ts": `${IMPORTS}export type EntryRow = DeviceRow<typeof todos>;` };
    const imported = `import type { EntryRow } from "./entry";`;
    expect(reading(`${imported}\nreadRows<EntryRow & { touched: number }>(db, q);`, others)).toEqual([]);
    expect(reading(`${imported}\nreadRows<Pick<EntryRow, "id">>(db, q);`, others)).toEqual([]);
  });

  it.each([
    ["a type that can't be resolved", "Parameters<typeof toPlan>[0]"],
    ["a record", "Record<string, unknown>"],
    ["a package's type", "FromPackage"],
    ["a union with a type that can't be resolved", `DeviceRow<typeof todos, "id"> | FromPackage`],
  ])("fails as %s, named by its text", (_, type) => {
    const imported = `import type { FromPackage } from "@caretook/data/schema";`;
    expect(reading(`${imported}\nreadRows<${type}>(db, q);`)).toEqual([`${READING} ${type}`]);
    expect(reading(`${imported}\ntype Row = ${type};\nreadRows<Row>(db, q);`)).toEqual([`${READING} Row`]);
  });

  it("passes as a type parameter", () => {
    expect(reading("const all = <T>(q: Query) => db.getAll<T>(q);")).toEqual([]);
  });

  it("fails as an intersection with no derived part", () => {
    const columns = "type DocumentColumns = { id: string };";
    expect(reading(`${columns}\nreadRows<DocumentColumns & { body: string }>(db, q);`)).toEqual([
      `${READING} inline`,
    ]);
    expect(
      reading(`${columns}\ntype Source = DocumentColumns & { body: string };\nreadRows<Source>(db, q);`),
    ).toEqual([`${READING} Source`]);
    expect(reading("readRows<Undeclared & { body: string }>(db, q);")).toEqual([`${READING} inline`]);
  });

  it("judges every part of an intersection with a derived part", () => {
    const row = `DeviceRow<typeof todos, "id">`;
    const imported = `import type { FromPackage } from "@caretook/data/schema";\ntype Hand = { id: string };`;
    expect(reading(`${imported}\nreadRows<${row} & FromPackage>(db, q);`)).toEqual([
      `${READING} ${row} & FromPackage`,
    ]);
    expect(reading(`${imported}\nreadRows<${row} & Hand & { more: number }>(db, q);`)).toEqual([
      `${READING} Hand`,
    ]);
    expect(reading(`${imported}\nreadRows<${row} & Computed<{ uses: number }>>(db, q);`)).toEqual([]);
  });

  it.each([
    ["Computed", "type Computed<T> = { a: T };\nreadRows<Computed<string>>(db, q);"],
    [
      "Filled",
      `import type { DeviceRow, todos } from "../sync/schema";
type Filled<R, K extends keyof R> = { [P in keyof R]: P extends K ? R[P] : R[P] };
readRows<Filled<DeviceRow<typeof todos, "id">, "id">>(db, q);`,
    ],
  ])("is no derived row for another type named %s", (_, source) => {
    expect(rowFailures({ [READING]: source })).toHaveLength(1);
  });
});
