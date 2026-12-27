import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { main } from "./compareBottles.mjs";

it("gives the test the other commit's rules, and removes them after", () => {
  const calls = [];
  const run = (command, args, options) => {
    calls.push([command, args, options]);
    return { status: command === "pnpm" ? 3 : 0 };
  };
  expect(main(["abc123"], { run, env: {} })).toBe(3);
  expect(calls.map(([command]) => command)).toEqual(["git", "tar", "pnpm"]);
  expect(calls[0][1]).toContain("abc123");
  const dir = calls[2][2].env.SCAN_COMPARE_DIR;
  expect(dir).toMatch(/scan-compare-.*packages\/data\/src\/domain$/);
  expect(existsSync(dir.replace(/\/packages\/.*/, ""))).toBe(false);
});

it("runs nothing more where the commit isn't known, and takes no flag for one", () => {
  const commands = [];
  const run = (command) => {
    commands.push(command);
    return { status: 128 };
  };
  expect(main([], { run, env: {} })).toBe(1);
  expect(commands).toEqual(["git"]);
  expect(() => main(["--output=x"], { run })).toThrow(/usage/);
});
