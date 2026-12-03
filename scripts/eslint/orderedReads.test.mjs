import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, expect, it, test } from "vitest";
import { orderedReads, unorderedSql } from "./ordered-reads.mjs";
import { ceilingRules } from "./plugin.mjs";

// `ordered-reads` (ordered-reads.mjs): a read compared or shown in order says its order, in tests
// and in device queries.

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 2024, sourceType: "module" },
});

const TEST = "packages/data/src/services/assistantAction.int.test.ts";
const DEVICE = "apps/web/app/lib/todos/todos.sync.ts";

const inTest = (/** @type {string} */ code) => ({ code, filename: TEST });
const inDevice = (/** @type {string} */ code) => ({ code, filename: DEVICE });
const badTest = (/** @type {string} */ code) => ({ ...inTest(code), errors: [{ messageId: "test" }] });
const badSql = (/** @type {string} */ code) => ({ ...inDevice(code), errors: [{ messageId: "sql" }] });
const badSelect = (/** @type {string} */ code) => ({ ...inDevice(code), errors: [{ messageId: "select" }] });

// The B-1228 shape: a same-file helper, returned from setup and destructured.
const SETUP = `
const setup = async () => {
  const entriesOf = async () => getDb().select().from(entries).where(eq(entries.groupId, id));
  const sortedOf = async () => getDb().select().from(entries).orderBy(asc(entries.id));
  return { entriesOf, sortedOf };
};
`;

tester.run("ordered-reads", orderedReads, {
  valid: [
    // Ordered.
    inTest(`${SETUP}const { sortedOf } = await setup();\nexpect(await sortedOf()).toEqual([a, b]);`),
    inTest("expect(await db.select().from(t).orderBy(t.id)).toEqual([a, b]);"),
    inTest("expect(await db.query.todos.findMany({ where, orderBy: [asc(t.id)] })).toEqual([a, b]);"),
    // One row, compared without order, or a sorted copy.
    inTest(`${SETUP}const { entriesOf } = await setup();\nexpect(await entriesOf()).toEqual([a]);`),
    inTest(
      `${SETUP}const { entriesOf } = await setup();\nexpect(await entriesOf()).toEqual(expect.arrayContaining([a, b]));`,
    ),
    inTest("const rows = await db.select().from(t);\nexpect(rows.map((r) => r.id).sort()).toEqual([a, b]);"),
    inTest("const rows = await db.select().from(t);\nexpect(rows).toHaveLength(2);"),
    // Not a read: a plain list.
    inTest("const ids = [a, b];\nexpect(ids).toEqual([a, b]);"),
    // A device query outside a device-query file is the test half's alone.
    { code: "const q = 'SELECT id FROM todo';", filename: "apps/web/app/lib/todos/todoView.ts" },
    // Device SQL: ordered, one row, aggregates only, no FROM, a one-row reader.
    inDevice("const q = `SELECT id FROM todo WHERE group_id = ? ORDER BY position, id`;"),
    inDevice("const q = 'SELECT id FROM todo WHERE id = ? LIMIT 1';"),
    inDevice("const q = 'SELECT COUNT(*) AS n FROM todo WHERE group_id = ?';"),
    inDevice("const q = 'SELECT COALESCE(MAX(position), 0) AS top, count(*) AS n FROM todo';"),
    inDevice("const q = 'SELECT EXISTS (SELECT 1 FROM todo WHERE id = ?) AS found';"),
    inDevice("const row = await db.powersync.getOptional('SELECT id FROM todo WHERE id = ?', [id]);"),
    inDevice("const row = await tx.get(`SELECT title FROM todo WHERE id = ?`, [id]);"),
    inDevice("const ONE = 'SELECT id FROM todo WHERE id = ?';\nconst row = await db.getOptional(ONE, [id]);"),
    // One row by a top-level id, whatever reads it.
    inDevice(
      "const [row] = await readRows(db, { sql: 'SELECT title FROM todo WHERE id = ? AND deleted_at IS NULL' });",
    ),
    inDevice("const q = `SELECT t.title FROM todo t WHERE t.group_id = ? AND t.id = ?`;"),
    inDevice(
      "const q = `WITH RECURSIVE up(id) AS (SELECT id FROM todo WHERE id = ?) SELECT t.id FROM todo t JOIN up USING (id) ORDER BY t.id`;",
    ),
    // Not SQL.
    inDevice("const label = 'Select a todo';"),
    inDevice("const words = 'With care';"),
    // Drizzle: ordered, one row, a subquery.
    inDevice("const rows = await tx.select().from(todos).where(eq(todos.groupId, id)).orderBy(todos.id);"),
    inDevice("const [row] = await tx.select().from(todos).where(eq(todos.id, id)).limit(1);"),
    inDevice("const row = await tx.select().from(todos).where(eq(todos.id, id)).get();"),
    inDevice(
      "const rows = await tx.select().from(todos).where(inArray(todos.id, tx.select({ id: links.todoId }).from(links))).orderBy(todos.id);",
    ),
    // The exception form.
    inDevice(
      "// eslint-disable-next-line rule-to-test/ordered-reads -- read into a Set\nconst q = 'SELECT id FROM todo';",
    ),
  ],
  invalid: [
    // The B-1228 shape: a same-file helper with no orderBy, compared with a two-row array.
    badTest(`${SETUP}const { entriesOf } = await setup();\nexpect(await entriesOf()).toEqual([a, b]);`),
    // Compared with another unordered read (B-1228 as it was).
    badTest(
      `${SETUP}const { entriesOf } = await setup();\nconst before = await entriesOf();\nexpect(await entriesOf()).toEqual(before);`,
    ),
    // Directly, through a const, mapped, and findMany.
    badTest("expect(await db.select().from(t).where(w)).toStrictEqual([a, b]);"),
    badTest("const rows = await db.select().from(t);\nexpect(rows.map((r) => r.id)).toEqual([a, b, c]);"),
    badTest("expect(await db.query.todos.findMany({ where })).toEqual([a, b]);"),
    badTest(
      "async function listOf() {\n  return db.select().from(t);\n}\nexpect(await listOf()).toEqual([a, b]);",
    ),
    // Same-named helpers in separate blocks: each call is judged by its own helper.
    {
      ...inTest(
        "describe('a', () => {\n  const listOf = () => db.select().from(t).orderBy(t.id);\n  it('x', async () => expect(await listOf()).toEqual([a, b]));\n});\n" +
          "describe('b', () => {\n  const listOf = () => db.select().from(t);\n  it('y', async () => expect(await listOf()).toEqual([a, b]));\n});",
      ),
      errors: [{ messageId: "test", line: 7 }],
    },
    // A list SELECT with no ORDER BY; a window's or subquery's ORDER BY isn't the list's.
    badSql("const q = `SELECT id, title FROM todo WHERE group_id = ?`;"),
    badSql("const q = 'SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS n FROM todo';"),
    badSql("const q = 'WITH open AS (SELECT id FROM todo ORDER BY id) SELECT id FROM open';"),
    badSql("const q = 'SELECT group_id, COUNT(*) FROM todo GROUP BY group_id';"),
    // A subquery's aggregate isn't the outer list's: in the select list, or in FROM.
    badSql(
      "const q = 'SELECT (SELECT COUNT(*) FROM todo t WHERE t.group_id = g.id) AS n FROM care_group g';",
    ),
    badSql("const q = 'SELECT n FROM (SELECT group_id, COUNT(*) AS n FROM todo GROUP BY group_id)';"),
    badSql("const rows = await db.getAll('SELECT id FROM todo LIMIT 10');"),
    // An id that doesn't pin one row: OR, a join, a list, another column, a subquery's.
    badSql("const q = 'SELECT id FROM todo WHERE id = ? OR parent_id = ?';"),
    badSql("const q = 'SELECT t.id FROM todo t JOIN todo_tag l ON l.todo_id = t.id WHERE t.id = ?';"),
    badSql("const q = 'SELECT id FROM todo WHERE id IN (?, ?)';"),
    badSql("const q = 'SELECT id FROM todo WHERE parent_id = ?';"),
    badSql("const q = 'SELECT id FROM todo WHERE group_id IN (SELECT group_id FROM todo WHERE id = ?)';"),
    // A Drizzle select chain with no orderBy.
    badSelect("const rows = await tx.select().from(todos).where(eq(todos.groupId, id));"),
    badSelect("const rows = await tx.select().from(todos).limit(5);"),
  ],
});

describe("unorderedSql", () => {
  test("reads only the statement's own clauses", () => {
    expect(unorderedSql("SELECT id FROM todo WHERE title = 'ORDER BY'")).toBe(true);
    expect(unorderedSql("  -- the open ones\n  SELECT id FROM todo ORDER BY id")).toBe(false);
    expect(unorderedSql("SELECT id FROM todo LIMIT 1, 5")).toBe(true);
    expect(unorderedSql("UPDATE todo SET title = ? WHERE id = ?")).toBe(false);
    expect(unorderedSql("(SELECT done_at FROM todo WHERE id = parent_id)")).toBe(false);
  });

  test("reads past comments, but not a comment's marks inside a string", () => {
    // An apostrophe in a block comment doesn't open a string that hides the ORDER BY.
    expect(unorderedSql("SELECT id FROM todo /* the group's own */ ORDER BY id")).toBe(false);
    // A commented-out ORDER BY doesn't order the read.
    expect(unorderedSql("SELECT id FROM todo\n-- ORDER BY id\n")).toBe(true);
    expect(unorderedSql("SELECT id FROM todo /* ORDER BY id */")).toBe(true);
    // Inside a string, `--` and `/*` are text: what follows the string still counts.
    expect(unorderedSql("SELECT id FROM todo WHERE title <> '--' ORDER BY id")).toBe(false);
    expect(unorderedSql("SELECT id FROM todo WHERE title <> '/*' ORDER BY id")).toBe(false);
  });
});

describe("ordered-reads' ceiling", () => {
  test("runs on the TypeScript tests and the app's device queries", () => {
    const block = ceilingRules.find((b) => b.rules && "caretook/ordered-reads" in b.rules);
    expect(block?.files).toEqual(["**/*.test.{ts,tsx}", "apps/web/app/**/*.sync.ts"]);
  });
});
