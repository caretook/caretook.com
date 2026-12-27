import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { main } from "./compareBottles.mjs";

test("gives the test the other commit's rules, and removes them after", () => {
  const calls = [];
  const run = (command, args, options) => {
    calls.push([command, args, options]);
    return { status: command === "pnpm" ? 3 : 0 };
  };
  assert.equal(main(["abc123"], { run, env: {} }), 3);
  assert.deepEqual(
    calls.map(([command]) => command),
    ["git", "tar", "pnpm"],
  );
  assert.ok(calls[0][1].includes("abc123"));
  const dir = calls[2][2].env.SCAN_COMPARE_DIR;
  assert.match(dir, /scan-compare-.*packages\/data\/src\/domain$/);
  assert.equal(existsSync(dir.replace(/\/packages\/.*/, "")), false);
});

test("runs nothing where the commit isn't known, and takes no flag for one", () => {
  const commands = [];
  const run = (command) => {
    commands.push(command);
    return { status: 128 };
  };
  assert.equal(main([], { run, env: {} }), 1);
  assert.deepEqual(commands, ["git"]);
  assert.throws(() => main(["--output=x"], { run }), /usage/);
});
