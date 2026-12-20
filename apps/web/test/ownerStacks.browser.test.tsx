import { createElement } from "react";
import { expect, test } from "vitest";

test("every element shares one owner stack, however few were made", () => {
  const stacks = [1, 2].map(
    (n) => (createElement("i", { id: String(n) }) as unknown as { _debugStack: Error })._debugStack,
  );
  expect(stacks[0]).toBeInstanceOf(Error);
  expect(stacks[1]).toBe(stacks[0]);
});
