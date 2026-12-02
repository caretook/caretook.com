import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, describe, expect, it, test } from "vitest";
import { moveCeiling, rewriteCeilings, withCeiling } from "./ceiling.mjs";
import { ceilingRules, rules } from "./plugin.mjs";

// The ceiling (ceiling.mjs), on a toy rule that reports every `debugger`.

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

/** @type {import("eslint").Rule.RuleModule} */
const noDebugger = {
  meta: { type: "problem", schema: [], messages: { debugger: "No debugger." } },
  create(context) {
    return { DebuggerStatement: (node) => context.report({ node, messageId: "debugger" }) };
  },
};

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 2024, sourceType: "module" },
});

const CEILINGS = { "apps/web/app/old.ts": 2 };
const OLD = "apps/web/app/old.ts";
const NEW = "apps/web/app/new.ts";
const hit = { messageId: "debugger" };

tester.run("no-debugger-toy", withCeiling(noDebugger, CEILINGS), {
  valid: [
    { code: "debugger;\ndebugger;", filename: OLD },
    { code: "debugger;", filename: OLD },
    { code: "const a = 1;", filename: NEW },
    {
      code: "debugger;\ndebugger;\n// eslint-disable-next-line rule-to-test/no-debugger-toy -- a reason\ndebugger;",
      filename: OLD,
    },
    {
      code: "/* eslint-disable rule-to-test/no-debugger-toy */\ndebugger;\ndebugger;",
      filename: NEW,
    },
  ],
  invalid: [
    { code: "debugger;\ndebugger;\ndebugger;", filename: OLD, errors: [hit, hit, hit] },
    { code: "debugger;", filename: NEW, errors: [hit] },
    // Another rule's disable comment doesn't cover it.
    {
      code: "debugger;\ndebugger;\n// eslint-disable-next-line no-console\ndebugger;",
      filename: OLD,
      errors: [hit, hit, hit],
    },
    // Only the hit before the block comment counts, and it is over a new file's 0.
    {
      code: "debugger;\n/* eslint-disable rule-to-test/no-debugger-toy */\ndebugger;\ndebugger;",
      filename: NEW,
      errors: [hit],
    },
    {
      code: "/* eslint-disable rule-to-test/no-debugger-toy */\ndebugger;\n/* eslint-enable rule-to-test/no-debugger-toy */\ndebugger;",
      filename: NEW,
      errors: [hit],
    },
  ],
});

describe("the ceiling", () => {
  test("its report says the count and how a moved file keeps its ceiling", () => {
    const reports = [];
    const rule = withCeiling(noDebugger, CEILINGS);
    expect(rule.meta?.messages?.debugger).toMatch(/^No debugger\. \(\{\{ ceilingCount \}\} here/);
    expect(rule.meta?.messages?.debugger).toContain("--move <from> <to>");
    const listeners = rule.create(
      /** @type {any} */ ({
        id: "caretook/no-debugger-toy",
        filename: "/elsewhere/x.ts",
        sourceCode: { getDisableDirectives: () => ({ directives: [] }) },
        report: (d) => reports.push(d),
      }),
    );
    const node = { type: "DebuggerStatement", loc: { start: { line: 1, column: 0 } } };
    /** @type {any} */ (listeners).DebuggerStatement(node);
    expect(reports).toEqual([]);
    /** @type {any} */ (listeners)["Program:exit"]({});
    expect(reports).toMatchObject([
      { data: { ceilingCount: "1", ceilingMax: "0", ceilingRule: "no-debugger-toy" } },
    ]);
  });

  test("every rule in ceilingRules is wrapped", () => {
    const ids = ceilingRules.flatMap((block) => Object.keys(block.rules ?? {}));
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const rule = rules[id.slice(id.indexOf("/") + 1)];
      for (const text of Object.values(rule?.meta?.messages ?? {}))
        expect(text).toContain("--move <from> <to>");
    }
  });
});

describe("the ceilings' rewrite", () => {
  const old = { "a.ts": 3, "b.ts": 2, "c.ts": 1 };

  test("lowers counts and drops files at 0", () => {
    const { ceilings, raised } = rewriteCeilings(old, { "a.ts": 2, "b.ts": 2, "c.ts": 0 });
    expect(raised).toEqual([]);
    expect(ceilings).toEqual({ "a.ts": 2, "b.ts": 2 });
  });

  test("refuses a raise, or a new file, without --seed", () => {
    const { ceilings, raised } = rewriteCeilings(old, { "a.ts": 4, "b.ts": 1, "d.ts": 1 });
    expect(raised).toEqual([
      { path: "a.ts", from: 3, to: 4 },
      { path: "d.ts", from: 0, to: 1 },
    ]);
    expect(ceilings).toBe(old);
  });

  test("takes a raise when seeding", () => {
    expect(rewriteCeilings({}, { "b.ts": 1, "a.ts": 4, "z.ts": 0 }, { seed: true }).ceilings).toEqual({
      "a.ts": 4,
      "b.ts": 1,
    });
  });

  test("--move carries a count to the new path, and adds into a merged file", () => {
    expect(moveCeiling(old, "a.ts", "moved/a.ts")).toEqual({ "b.ts": 2, "c.ts": 1, "moved/a.ts": 3 });
    expect(moveCeiling(old, "c.ts", "b.ts")).toEqual({ "a.ts": 3, "b.ts": 3 });
    expect(() => moveCeiling(old, "none.ts", "x.ts")).toThrow(/no ceiling/);
  });
});
