// @ts-check
// `no-wall-clock`: a test reads no wall clock. `Date.now()` and an argless `new Date()` are
// refused in a Vitest test file; `new Date(<value>)` is always fine. A unit or component test
// that fixes the JS clock anywhere in the file (`vi.useFakeTimers` or `vi.setSystemTime`) may
// read it; an integration test (`*.int.test.ts`) may not, since Postgres keeps real time and fake
// timers can stall the database client: it passes an explicit time or reads the database's. A
// measured duration is a reasoned exception (a disable comment). Tests: noWallClock.test.mjs.

/** @typedef {import("eslint").Rule.RuleModule} RuleModule */
/** @typedef {import("estree").Node} Node */

const FAKE_CLOCK = new Set(["useFakeTimers", "setSystemTime"]);

const isIntegrationTest = (/** @type {string} */ filename) => /\.int\.test\.ts$/.test(filename);

/** Whether `node` is `Date`, or `globalThis.Date`. */
const isDate = (/** @type {any} */ node) =>
  (node?.type === "Identifier" && node.name === "Date") ||
  (node?.type === "MemberExpression" &&
    !node.computed &&
    node.object.type === "Identifier" &&
    node.object.name === "globalThis" &&
    node.property.type === "Identifier" &&
    node.property.name === "Date");

/** @type {RuleModule} */
export const noWallClock = {
  meta: {
    type: "problem",
    docs: {
      description:
        "No wall clock in tests: `Date.now()` and an argless `new Date()` only where the file fixes the JS clock, and never in an integration test.",
    },
    schema: [],
    messages: {
      wallClock:
        '`{{ call }}` reads the wall clock, so the test\'s result depends on when it runs. Pass a fixed time (`new Date("2026-01-01T12:00:00Z")`) or fix the clock in this file (`vi.useFakeTimers()`, `vi.setSystemTime(…)`). A measured duration is an exception: `// eslint-disable-next-line caretook/no-wall-clock -- <reason>`.',
      integration:
        "`{{ call }}` reads the wall clock in an integration test, where a fake JS clock doesn't count (Postgres keeps real time, and fake timers can stall the database client). Pass an explicit time or read the database's (`transactionNow`). A measured duration is an exception: `// eslint-disable-next-line caretook/no-wall-clock -- <reason>`.",
    },
  },
  create(context) {
    const integration = isIntegrationTest(context.filename);
    /** @type {{ node: Node; call: string }[]} */
    const reads = [];
    let fakeClock = false;
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression" || callee.computed || callee.property.type !== "Identifier")
          return;
        const name = callee.property.name;
        if (callee.object.type === "Identifier" && callee.object.name === "vi" && FAKE_CLOCK.has(name)) {
          fakeClock = true;
        } else if (name === "now" && isDate(callee.object)) {
          reads.push({ node, call: "Date.now()" });
        }
      },
      NewExpression(node) {
        if (node.arguments.length === 0 && isDate(node.callee)) reads.push({ node, call: "new Date()" });
      },
      "Program:exit"() {
        if (fakeClock && !integration) return;
        for (const { node, call } of reads) {
          context.report({ node, messageId: integration ? "integration" : "wallClock", data: { call } });
        }
      },
    };
  },
};
