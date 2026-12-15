import { RuleTester } from "eslint";
import { afterAll, describe, expect, it, test } from "vitest";
import { noWallClock } from "./no-wall-clock.mjs";
import { ceilingRules } from "./plugin.mjs";

// `no-wall-clock` (no-wall-clock.mjs): a test reads no wall clock unless it fixes the JS clock,
// and an integration test never.

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: "module" } });

const unit = "packages/data/src/domain/dose.test.ts";
const integration = "packages/data/src/models/todo/todoModel.int.test.ts";

const valid = (/** @type {string} */ code, filename = unit) => ({ code, filename });
const invalid = (/** @type {string} */ code, messageId = "wallClock", filename = unit) => ({
  code,
  filename,
  errors: [{ messageId }],
});

tester.run("no-wall-clock", noWallClock, {
  valid: [
    // A fixed time.
    valid('const at = new Date("2026-01-01");'),
    valid("const at = new Date(Date.UTC(2026, 0, 1));"),
    valid("const at = new Date(start.getTime() + 60_000);"),
    // A file that fixes the JS clock, before or after the read.
    valid('vi.setSystemTime(new Date("2026-01-01"));\nconst at = Date.now();'),
    valid('test("now", () => { expect(new Date()).toBeTruthy(); });\nbeforeEach(() => vi.setSystemTime(0));'),
    valid("beforeEach(() => { vi.useFakeTimers(); });\nconst at = new Date();"),
    valid('vi.useFakeTimers({ now: new Date("2026-01-01") });\nconst at = Date.now();', "a.browser.test.tsx"),
    valid('vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });\nconst at = Date.now();'),
    // A `toFake` the rule can't read counts as faking `Date`.
    valid("vi.useFakeTimers({ toFake: timers });\nconst at = Date.now();"),
    valid("vi.useFakeTimers({ toFake: [...timers] });\nconst at = Date.now();"),
    valid("vi.useFakeTimers(options);\nconst at = Date.now();"),
    // Another object's `now`.
    valid("const at = performance.now();"),
    valid("const at = clock.now();"),
    // An integration test with a fixed time.
    valid('const at = new Date("2026-01-01T12:00:00Z");', integration),
  ],
  invalid: [
    invalid("const at = Date.now();"),
    invalid("const at = new Date();"),
    invalid("const at = new Date;"),
    invalid("const at = globalThis.Date.now();"),
    // Another object's fake clock is not Vitest's.
    invalid("clock.useFakeTimers();\nconst at = Date.now();"),
    // Fake timers that leave `Date` real.
    invalid('vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });\nconst at = Date.now();'),
    invalid("const at = Date.now();", "wallClock", "scripts/project/x.test.mjs"),
    // An integration test: a fake JS clock doesn't count.
    invalid('vi.setSystemTime(new Date("2026-01-01"));\nconst at = Date.now();', "integration", integration),
    invalid("vi.useFakeTimers();\nconst at = new Date();", "integration", integration),
    invalid("const at = new Date();", "integration", integration),
  ],
});

describe("no-wall-clock's ceiling", () => {
  test("runs on every Vitest test file", () => {
    const block = ceilingRules.find((b) => b.rules && "caretook/no-wall-clock" in b.rules);
    expect(block?.files).toEqual(["**/*.test.{ts,tsx,mjs}"]);
  });
});
