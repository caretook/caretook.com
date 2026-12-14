// same-code.mjs: which edits leave a module's code as it was.
import { describe, expect, it } from "vitest";
import { sameCode } from "./same-code.mjs";

const BEFORE = `// What it is.
import { one } from "./one";
/** Adds. */
export const add = (a: number) => {
  return a + one; // the sum
};
`;

describe("same-code.mjs", () => {
  it.each([
    ["a comment's words", BEFORE.replace("What it is.", "What it really is.")],
    ["a comment added, a JSDoc one removed", `${BEFORE.replace("/** Adds. */\n", "")}// The end.\n`],
    ["a line wrapped and blank lines", BEFORE.replace("(a: number)", "(\n\n  a: number\n)")],
  ])("%s is the same code", async (_kind, after) => {
    expect(await sameCode("x.ts", BEFORE, after)).toBe(true);
  });

  it.each([
    ["a value", BEFORE.replace("a + one", "a - one")],
    ["a directive comment added", BEFORE.replace("// the sum", "// @ts-expect-error the sum")],
    ["a bundler's comment added", BEFORE.replace('"./one"', '/* @vite-ignore */ "./one"')],
    ["a line break that ends the statement", BEFORE.replace("return a", "return\n a")],
    ["a string that looks like a comment", BEFORE.replace('"./one"', '"./one//x"')],
    ["a file that no longer parses", `${BEFORE}}`],
  ])("%s is a change of code", async (_kind, after) => {
    expect(await sameCode("x.ts", BEFORE, after)).toBe(false);
  });

  it("template and JSX text keep their whitespace", async () => {
    expect(await sameCode("x.ts", "export const a = `b c`;", "export const a = `b  c`;")).toBe(false);
    const jsx = (text) => `export const A = () => <p>${text}</p>;`;
    expect(await sameCode("x.tsx", jsx("b // c"), jsx("b // d"))).toBe(false);
  });
});
