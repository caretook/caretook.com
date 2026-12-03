import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, expect, it, test } from "vitest";
import { ceilingRules } from "./plugin.mjs";
import { typedDeviceRows } from "./typed-device-rows.mjs";

// `typed-device-rows` (typed-device-rows.mjs), type-aware, on the stubs in
// fixtures/typed-device-rows/ (its own tsconfig; each case's code stands in for file.ts).

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures/typed-device-rows");
const filename = resolve(FIXTURES, "file.ts");

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 2024,
    sourceType: "module",
    parserOptions: { projectService: true, tsconfigRootDir: FIXTURES },
  },
});

const HEADER = `
import type { Computed, Filled, Loose } from "./sync/deviceRow";
import type { DeviceRow } from "./sync/schema";
import type { LocalQuery, SqlRunner, SyncDb } from "./sync/client";
import { members, providers } from "./sync/schema";
import { readRows, useLiveQuery, useLiveRows, useRememberedQuery } from "./sync/client";
import type { FilledRow, HandInterface, HandRow, LooseRow, MemberRow, ProviderRow } from "./rows";
declare const db: SyncDb;
declare const tx: SqlRunner & { executeBatch(sql: string): Promise<void> };
declare const query: LocalQuery;
declare const key: { groupId: string; name: string };
`;

const code = (/** @type {string} */ body) => ({ code: HEADER + body, filename });
const invalid = (/** @type {string} */ body) => ({ ...code(body), errors: [{ messageId: "handWritten" }] });

tester.run("typed-device-rows", typedDeviceRows, {
  valid: [
    // A DeviceRow alias, written or imported, on each reader.
    code("const rows = useLiveQuery<MemberRow>('SELECT id, display_name FROM member', [], []);"),
    code("const rows = await db.powersync.getAll<MemberRow>('SELECT id, display_name FROM member');"),
    code("const rows = await tx.getAll<ProviderRow>('SELECT id, name FROM provider');"),
    code("const rows = await readRows<ProviderRow>(db, query);"),
    code("const row = await db.powersync.get<DeviceRow<typeof members, 'id'>>('SELECT id FROM member');"),
    code(
      "type Local = DeviceRow<typeof members, 'role'>;\nconst row = await db.powersync.getOptional<Local>('SELECT role FROM member');",
    ),
    // Beside an object literal, for computed columns.
    code("const rows = await readRows<MemberRow & { place_name: string }>(db, query);"),
    code(
      "type Placed = MemberRow & { place_name: string };\nconst rows = await readRows<Placed>(db, query);",
    ),
    // A union of two, and of intersections.
    code("const rows = await readRows<MemberRow | ProviderRow>(db, query);"),
    code("const rows = await readRows<(MemberRow & { n: number }) | ProviderRow>(db, query);"),
    // Two aliases over the same row, in a union.
    code(
      "type A = MemberRow & { a: string };\ntype B = MemberRow & { b: string };\nconst rows = await readRows<A | B>(db, query);",
    ),
    // Adjusted by Filled, Loose, Pick or Omit; computed columns only.
    code("const rows = await readRows<FilledRow>(db, query);"),
    code("const rows = await readRows<LooseRow>(db, query);"),
    code("const rows = await readRows<Filled<MemberRow, 'display_name'>>(db, query);"),
    code("const rows = await readRows<Loose<MemberRow, 'display_name'>>(db, query);"),
    code("const rows = await readRows<Pick<MemberRow, 'id'>>(db, query);"),
    code("const rows = await readRows<Computed<{ n: number }>>(db, query);"),
    // A generic alias over a built row, nested, by default, or read off the initial value.
    code("type Identity<T> = T;\nconst rows = await readRows<Identity<MemberRow>>(db, query);"),
    code("type Identity<T> = T;\nconst rows = await readRows<Identity<Identity<MemberRow>>>(db, query);"),
    code("type Row<T = MemberRow> = T & { n: number };\nconst rows = await readRows<Row>(db, query);"),
    code(
      "type Placed<T> = T & { p: string };\nconst rows = useLiveQuery('SELECT id FROM member', [], [] as Placed<MemberRow>[]);",
    ),
    // A type parameter: its caller is checked.
    code("const all = <T>(q: LocalQuery) => db.powersync.getAll<T>(q.sql, q.params);"),
    // Inferred from the initial value.
    code("const rows = useLiveQuery('SELECT id, display_name FROM member', [], [] as MemberRow[]);"),
    code(
      "declare const initial: FilledRow[];\nconst rows = useLiveQuery('SELECT id FROM member', [], initial);",
    ),
    // An inferred Computed row (its identity alias erased), cast or declared.
    code(
      "const rows = useLiveQuery('SELECT count(*) AS n FROM member', [], [] as Computed<{ n: number }>[]);",
    ),
    code(
      "declare const initial: Computed<{ n: number }>[];\nconst { rows } = useLiveRows('SELECT count(*) AS n FROM member', [], initial);",
    ),
    // useLiveRows and useRememberedQuery: inferred off `.rows` and `.value`, or written.
    code("const { rows } = useLiveRows('SELECT id FROM member', [], [] as MemberRow[]);"),
    code("const { value } = useRememberedQuery(key, query, [] as MemberRow[]);"),
    code("const { rows } = useLiveRows<MemberRow>('SELECT id FROM member', [], []);"),
    code("const { value } = useRememberedQuery<MemberRow>(key, query);"),
    // Indexed access and typeof, over a built row.
    code("type Rows = { current: MemberRow };\nconst rows = await readRows<Rows['current']>(db, query);"),
    code("declare const row: MemberRow;\nconst rows = await readRows<typeof row>(db, query);"),
    // Not a device read: a Map's get, any other getAll, watch with no row type.
    code("const byId = new Map<string, HandRow>();\nconst one = byId.get('a');"),
    code("declare const form: { getAll(name: string): string[] };\nconst ids = form.getAll('id');"),
    code("const updates = db.powersync.watch('SELECT id FROM member', []);"),
    // The exception form.
    code(
      "// eslint-disable-next-line rule-to-test/typed-device-rows -- a count, not a row\nconst rows = await readRows<{ n: number }>(db, query);",
    ),
  ],
  invalid: [
    // A hand-written type: inline, aliased, an interface, on a narrowed runner.
    invalid("const rows = await readRows<{ id: string }>(db, query);"),
    invalid("const rows = await db.powersync.getAll<HandRow>('SELECT id, display_name FROM member');"),
    invalid("const row = await db.powersync.get<HandInterface>('SELECT id FROM member');"),
    invalid("const rows = await tx.getAll<HandRow>('SELECT id FROM member');"),
    invalid("const rows = await readRows<Pick<HandRow, 'id'>>(db, query);"),
    invalid("const rows = await readRows<Filled<HandRow, 'id'>>(db, query);"),
    invalid("const rows = await readRows<Loose<HandRow, 'id'>>(db, query);"),
    invalid("const rows = useLiveQuery('SELECT id FROM member', [], [] as Filled<HandRow, 'id'>[]);"),
    // A generic alias over a hand-written row: its type parameter takes the argument's verdict.
    invalid("type Identity<T> = T;\nconst rows = await readRows<Identity<HandRow>>(db, query);"),
    invalid("type Identity<T> = T;\nconst rows = await readRows<Identity<Identity<HandRow>>>(db, query);"),
    invalid("type Row<T = HandRow> = T & { n: number };\nconst rows = await readRows<Row>(db, query);"),
    invalid(
      "type Placed<T> = T & { p: string };\nconst rows = useLiveQuery('SELECT id FROM member', [], [] as Placed<HandRow>[]);",
    ),
    // any, and nothing written (unknown).
    invalid("const rows = useLiveQuery<any>('SELECT id FROM member', [], []);"),
    invalid("const row = await db.powersync.getOptional('SELECT id FROM member');"),
    // Inferred from a hand-written initial value.
    invalid("const rows = useLiveQuery('SELECT id, display_name FROM member', [], [] as HandRow[]);"),
    // Inferred from a plain object literal, cast or declared.
    invalid("const rows = useLiveQuery('SELECT count(*) AS n FROM member', [], [] as { n: number }[]);"),
    invalid(
      "declare const initial: { n: number }[];\nconst { rows } = useLiveRows('SELECT count(*) AS n FROM member', [], initial);",
    ),
    // useLiveRows and useRememberedQuery: inferred from a hand row, nothing at all, or written.
    invalid("const { rows } = useLiveRows('SELECT id FROM member', [], [] as HandRow[]);"),
    invalid("const { value } = useRememberedQuery(key, query, [] as HandRow[]);"),
    invalid("const { value } = useRememberedQuery(key, query);"),
    invalid("const { rows } = useLiveRows<HandRow>('SELECT id FROM member', [], []);"),
    invalid("const { value } = useRememberedQuery<HandRow>(key, query);"),
    // A union with a hand-written member, and literals with no row in an intersection.
    invalid("const rows = await readRows<MemberRow | HandRow>(db, query);"),
    invalid("const rows = await readRows<{ a: string } & { b: string }>(db, query);"),
    // Indexed access and typeof, over a hand row or a value's object literal.
    invalid("type Rows = { current: HandRow };\nconst rows = await readRows<Rows['current']>(db, query);"),
    invalid("declare const row: HandRow;\nconst rows = await readRows<typeof row>(db, query);"),
    invalid("const row = { id: 'a' };\nconst rows = await readRows<typeof row>(db, query);"),
    // Another type of the same name as a row helper.
    invalid("type Computed2<T> = { a: T };\nconst rows = await readRows<Computed2<string>>(db, query);"),
  ],
});

describe("typed-device-rows' ceiling", () => {
  test("runs on the web app's source, not its tests", () => {
    const block = ceilingRules.find((b) => b.rules && "caretook/typed-device-rows" in b.rules);
    expect(block?.files).toEqual(["apps/web/app/**/*.{ts,tsx}"]);
    expect(block?.ignores).toEqual(expect.arrayContaining(["**/*.test.{ts,tsx}"]));
  });
});
