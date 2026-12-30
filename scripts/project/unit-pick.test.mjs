// unit-pick.mjs: a check's unit tests are the readers, the diff's own and the nearest related.
import { describe, expect, it } from "vitest";
import { pickUnits, readerTests } from "./unit-pick.mjs";

/** @type {Record<string, string>} Fictional files. */
const FILES = {
  "apps/web/app/lib/a.ts": "export const a = 1;",
  "apps/web/app/lib/a.test.ts": 'import { a } from "./a";',
  "apps/web/app/lib/uses.test.ts": 'import { b } from "~/lib/b";',
  "apps/web/app/lib/b.ts": 'import { a } from "./a";',
  "apps/web/app/lib/css.ts": 'import css from "./x.css?raw";',
  "apps/web/app/lib/css.test.ts": 'import { sheet } from "~/lib/css";',
  "packages/x/layout.test.ts": 'import { readdirSync } from "node:fs";',
  "packages/x/corpus.fixture.ts": 'import { readFileSync } from "fs";',
  "packages/x/middle.ts": 'export * from "./corpus.fixture";',
  "packages/x/corpus.test.ts": 'import { all } from "./middle";',
  "packages/x/spawns.test.ts": 'import { spawnSync } from "node:child_process";',
  "packages/x/globs.test.ts": 'const all = import.meta.glob("./*.ts");',
  "packages/x/copy.test.ts": 'await expect(text).toMatchFileSnapshot("../y/copy.json");',
  "packages/x/late.test.ts": 'const fs = await import("node:fs/promises");',
  "packages/x/plain.test.ts": 'import { z } from "zod"; // reads no fs',
};
const read = (/** @type {string} */ path) => FILES[path] ?? null;
const units = Object.keys(FILES).filter((f) => f.endsWith(".test.ts"));
const READERS = [
  "apps/web/app/lib/css.test.ts",
  "packages/x/copy.test.ts",
  "packages/x/corpus.test.ts",
  "packages/x/globs.test.ts",
  "packages/x/late.test.ts",
  "packages/x/layout.test.ts",
  "packages/x/spawns.test.ts",
];

describe("the unit tests a check picks", () => {
  it("counts a test a reader by itself or through what it imports, and one that can't be read", () => {
    expect(readerTests(units, read).sort()).toEqual(READERS);
    expect(readerTests(["gone.test.ts"], read)).toEqual(["gone.test.ts"]);
  });

  it("are every reader, whatever the diff, and no unrelated test", () => {
    expect(pickUnits({ units, related: [], changed: ["ops/x.sh"], bound: 0 }, read)).toEqual({
      keep: READERS,
      drop: [],
    });
  });

  it("add the diff's own past any bound, then the nearest related up to it", () => {
    const related = [
      "packages/x/plain.test.ts",
      "apps/web/app/lib/uses.test.ts",
      "packages/x/layout.test.ts",
    ];
    const changed = ["apps/web/app/lib/a.ts", "apps/web/app/lib/a.test.ts"];
    expect(pickUnits({ units, related, changed, bound: 9 }, read).drop).toEqual([]);
    expect(pickUnits({ units, related, changed, bound: 2 }, read)).toEqual({
      keep: [...READERS, "apps/web/app/lib/a.test.ts", "apps/web/app/lib/uses.test.ts"].sort(),
      drop: ["packages/x/plain.test.ts"],
    });
    expect(pickUnits({ units, related, changed, bound: 0 }, read).keep).toContain(
      "apps/web/app/lib/a.test.ts",
    );
  });

  it("leave out a changed test that isn't a unit one", () => {
    const changed = ["packages/x/y.int.test.ts"];
    expect(pickUnits({ units, related: changed, changed, bound: 5 }, read).keep).toEqual(READERS);
  });
});
