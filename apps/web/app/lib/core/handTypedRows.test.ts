import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// A raw query's row is typed from the device schema: `DeviceRow<typeof table, "a" | "b">`, adjusted by `Filled`
// and `Loose`, with `& { … }` for aliased and computed columns, or `Computed<{ … }>` when it has only those. A
// row typed by hand drifts from its table unseen, so a reader's type argument may not be one.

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

/** The row types typed by hand, each named by its declaring file and name, or its reader's file and `inline`. */
const handTyped = (files: Files): string[] => {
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
    if (ts.isIntersectionTypeNode(type)) {
      return type.types.some((part) => judge(part, at, seen).kind === "derived")
        ? DERIVED
        : { kind: "hand", at: [at] };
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
    return judgeName(name, type, seen);
  };

  const found = new Set<string>();
  const readerCall = new RegExp(`\\b(${READERS.join("|")})\\s*(\\?\\.)?\\s*<`);
  for (const [path, source] of Object.entries(files)) {
    if (!readerCall.test(source)) continue;
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && node.typeArguments?.[0]) {
        const { expression } = node;
        const called = ts.isPropertyAccessExpression(expression) ? expression.name : expression;
        if (ts.isIdentifier(called) && READERS.includes(called.text)) {
          const verdict = judge(node.typeArguments[0], `${path} inline`, []);
          if (verdict.kind === "hand") for (const name of verdict.at) found.add(name);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(path));
  }
  return [...found].sort();
};

/** What's wrong: rows typed by hand that no exception names, and exceptions (but `LATER`) that name none. */
const rowFailures = (files: Files, exceptions: Record<string, string>): string[] => {
  const found = handTyped(files);
  return [
    ...found
      .filter((name) => !Object.hasOwn(exceptions, name))
      .map((name) => `${name}: derive it from the device schema`),
    ...Object.entries(exceptions)
      .filter(([name, reason]) => reason !== LATER && !found.includes(name))
      .map(([name]) => `${name}: no longer typed by hand, so take it off EXCEPTIONS`),
  ];
};

/** A device row still to be derived from its table. */
const LATER = "code-health-16";
const NOT_A_TABLE = "not a device-schema table";
const CONVERTED = "converted values, not a device row";

/** Rows still typed by hand, by declaring file and type name or reading file and `inline`, with why. */
const EXCEPTIONS: Record<string, string> = {
  "components/todos/useQuickAddChains.ts ParentLinkRow": LATER,
  "lib/app-shell/gettingStarted.sync.ts FactsRow": LATER,
  "lib/app-shell/unsavedChanges.sync.ts inline": CONVERTED,
  "lib/app-shell/unsavedChanges.ts UnsavedRecord": CONVERTED,
  "lib/appointments/appointments.sync.ts inline": LATER,
  "lib/appointments/series.sync.ts FullSeriesRow": LATER,
  "lib/appointments/series.sync.ts SeriesRow": LATER,
  "lib/appointments/series.sync.ts inline": LATER,
  "lib/appointments/visitPrep.sync.ts inline": LATER,
  "lib/assistant/easyMode.sync.ts EasySetupRow": LATER,
  "lib/assistant/quickEntry.sync.ts inline": LATER,
  "lib/assistant/quickEntrySuggestions.sync.ts PredictionRow": LATER,
  "lib/calendars/detailsAllowed.sync.ts DetailsAllowedRow": LATER,
  "lib/care-groups/assistantsSwitch.sync.ts AssistantsSwitchRow": LATER,
  "lib/care-groups/assistantsSwitch.sync.ts MyAssistantsGroupRow": LATER,
  "lib/care-groups/members.sync.ts MemberDetailRow": LATER,
  "lib/care-groups/members.sync.ts inline": LATER,
  "lib/live-notes/editors.sync.ts EditorsRow": LATER,
  "lib/live-notes/editors.sync.ts LiveEditorsRow": LATER,
  "lib/live-notes/liveEntry.sync.ts ExistingRow": LATER,
  "lib/live-notes/liveEntry.sync.ts inline": LATER,
  "lib/live-notes/notes.sync.ts NoteDocRow": LATER,
  "lib/live-notes/notes.sync.ts inline": LATER,
  "lib/live-notes/titleSuggestions.ts TitleUse": CONVERTED,
  "lib/profiles/recipientDetails.ts RecipientDetailsRow": LATER,
  "lib/providers/entryProviders.ts EntryProviderLinkRow": LATER,
  "lib/providers/otherGroupProviders.sync.ts OtherGroupRow": LATER,
  "lib/providers/providers.sync.ts EntryRow": LATER,
  "lib/providers/providers.sync.ts LinkHistoryRow": LATER,
  "lib/providers/providers.sync.ts ProviderRow": LATER,
  "lib/providers/providers.sync.ts inline": LATER,
  "lib/search/search.sync.ts ConditionSourceRow": LATER,
  "lib/search/search.sync.ts EntrySourceRow": LATER,
  "lib/search/search.sync.ts HitRow": NOT_A_TABLE,
  "lib/search/search.sync.ts MedicationSourceRow": LATER,
  "lib/search/search.sync.ts ProviderSourceRow": LATER,
  "lib/search/search.sync.ts TodoSourceRow": LATER,
  "lib/search/search.sync.ts inline": NOT_A_TABLE,
  "lib/search/searchTables.sync.ts inline": NOT_A_TABLE,
  "lib/sync/client.ts inline": NOT_A_TABLE,
  "lib/sync/uploader.ts inline": LATER,
  "lib/timeline/entryMemberNames.sync.ts inline": LATER,
  "lib/timeline/entryMembers.sync.ts inline": LATER,
  "routes/app/groups/booklet/pages/timeline.tsx SymptomRow": LATER,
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
const reading = (source: string, others: Files = {}, exceptions: Record<string, string> = {}) =>
  rowFailures({ [READING]: IMPORTS + source, ...others }, exceptions).map((f) => f.slice(0, f.indexOf(":")));

describe("a raw query's row", () => {
  it("is derived from the device schema, in every reader in the app", () => {
    const files = appFiles();
    expect(Object.values(files).some((source) => source.includes("readRows<"))).toBe(true);
    expect(rowFailures(files, EXCEPTIONS)).toEqual([]);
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
    ["a type that can't be resolved", "Parameters<typeof toPlan>[0]"],
    ["a record", "Record<string, unknown>"],
    ["a package's type", "FromPackage"],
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

  it("is no derived row for another type of the same name", () => {
    expect(
      rowFailures({ [READING]: "type Computed<T> = { a: T };\nreadRows<Computed<string>>(db, q);" }, {}),
    ).toHaveLength(1);
  });

  it("passes with an exception, which fails once the row is derived", () => {
    const exceptions = { [`${READING} Row`]: "a reason", [`${READING} inline`]: "a reason" };
    const hand = "type Row = { id: string };\nreadRows<Row>(db, q);\nreadRows<{ id: string }>(db, q);";
    expect(reading(hand, {}, exceptions)).toEqual([]);
    expect(reading(`readRows<DeviceRow<typeof todos, "id">>(db, q);`, {}, exceptions)).toEqual(
      Object.keys(exceptions),
    );
  });

  it("may be derived before its exception goes, only when the exception says it's to be", () => {
    const derived = `type Row = DeviceRow<typeof todos, "id">;\nreadRows<Row>(db, q);`;
    expect(reading(derived, {}, { [`${READING} Row`]: LATER })).toEqual([]);
    expect(reading(derived, {}, { [`${READING} Row`]: CONVERTED })).toEqual([`${READING} Row`]);
  });
});
