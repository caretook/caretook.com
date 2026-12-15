// int-bound.mjs: past the bound, the related integration tests nearest the change.
import { describe, expect, it } from "vitest";
import { boundTests, relativeImports, sharedDepth } from "./int-bound.mjs";

const TEXTS = {
  "packages/data/src/models/notes.int.test.ts": 'import { listNotes } from "./notes";',
  "packages/data/src/models/todos.int.test.ts": 'import { x } from "../services/rules.ts";',
  "packages/api/src/router.int.test.ts": 'import { router } from "./router";',
  "apps/server/cron.int.test.ts": "",
};
const read = (f) => {
  if (!(f in TEXTS)) throw new Error("no such file");
  return TEXTS[f];
};

describe("int-bound.mjs", () => {
  it("reads relative imports bare, and shared folders", () => {
    expect([...relativeImports("a/b/x.int.test.ts", 'import "../c/index.ts"; import y from "zod";')]).toEqual(
      ["a/c"],
    );
    expect(sharedDepth("packages/data/src/a.ts", "packages/data/test/b.ts")).toBe(2);
    expect(sharedDepth("a.ts", "b.ts")).toBe(0);
  });

  it("keeps the must-keep tests whatever the bound, then by name, import and folder", () => {
    const related = [
      "apps/server/cron.int.test.ts",
      "packages/api/src/router.int.test.ts",
      "packages/data/src/models/todos.int.test.ts",
      "packages/data/src/services/rules.int.test.ts",
      "packages/data/src/models/notes.int.test.ts",
    ];
    const keep = ["packages/data/src/services/rules.ts", "packages/data/src/models/notes.int.test.ts"];
    expect(boundTests(related, keep, 3, read)).toEqual({
      keep: [
        "packages/data/src/models/notes.int.test.ts",
        "packages/data/src/services/rules.int.test.ts",
        "packages/data/src/models/todos.int.test.ts",
      ],
      drop: ["apps/server/cron.int.test.ts", "packages/api/src/router.int.test.ts"],
    });
    // Past the bound, a must-keep test still stays.
    expect(boundTests(related, keep, 0, read).keep).toEqual(["packages/data/src/models/notes.int.test.ts"]);
    // Folder nearness orders the rest: packages/ before apps/.
    expect(boundTests(related, keep, 4, read).drop).toEqual(["apps/server/cron.int.test.ts"]);
  });
});
