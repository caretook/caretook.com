// lint-reach.mjs: which files a diff's lint covers. A fixture repo in a throwaway folder:
// two modules behind a package's indexes, and files that take them each way.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lintReach } from "./lint-reach.mjs";

const SRC = "packages/data/src";
const APP = "apps/web/app";
const TREE = {
  "packages/data/package.json": JSON.stringify({
    name: "@caretook/data",
    exports: { ".": "./src/index.ts" },
  }),
  [`${SRC}/index.ts`]: `export * from "./domain";\n`,
  [`${SRC}/domain/index.ts`]: `export * from "./rules";\nimport { WORDS } from "./words";\nexport { WORDS as TERMS };\n`,
  [`${SRC}/domain/rules.ts`]: "export const rule = () => 1;\nexport type Rule = number;\n",
  [`${SRC}/domain/words.ts`]: "export const WORDS = [1];\n",
  [`${APP}/rule.ts`]: `import { rule } from "@caretook/data";\nexport const used = rule();\n`,
  [`${APP}/ruleType.ts`]: `import type { Rule } from "@caretook/data";\nexport type Mine = Rule;\n`,
  [`${APP}/ruleInline.ts`]: `export type Mine = import("@caretook/data").Rule;\n`,
  [`${APP}/all.ts`]: `import * as data from "@caretook/data";\nexport const n = data;\n`,
  [`${APP}/terms.ts`]: `import { TERMS } from "@caretook/data";\nexport const t = TERMS;\n`,
  [`${APP}/second.ts`]: `import { used } from "~/rule";\nexport const twice = used;\n`,
  [`${APP}/route.tsx`]: `import type { Route } from "./+types/route";\nexport type R = Route;\n`,
  "scripts/plain.mjs": `import "../${APP}/rule.ts";\n`,
};

let root, files;
const write = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
  files = [...new Set([...files, path])];
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "lint-reach-"));
  files = [];
  for (const [path, text] of Object.entries(TREE)) write(path, text);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const reach = (...changed) => lintReach(changed, files, root);

describe("lintReach", () => {
  it("lints a changed file and its direct importers, no JavaScript one and no further", async () => {
    expect(await reach(`${APP}/rule.ts`)).toEqual({ files: [`${APP}/rule.ts`, `${APP}/second.ts`], own: 1 });
  });

  it("follows an index to the files that take the changed module's names, types included", async () => {
    expect(await reach(`${SRC}/domain/rules.ts`)).toEqual({
      files: [
        `${APP}/all.ts`,
        `${APP}/rule.ts`,
        `${APP}/ruleInline.ts`,
        `${APP}/ruleType.ts`,
        `${SRC}/domain/index.ts`,
        `${SRC}/domain/rules.ts`,
        `${SRC}/index.ts`,
      ],
      own: 1,
    });
  });

  it("follows a name an index imports and exports under another", async () => {
    const { files: linted } = await reach(`${SRC}/domain/words.ts`);
    expect(linted).toContain(`${APP}/terms.ts`);
    expect(linted).not.toContain(`${APP}/rule.ts`);
  });

  it("leaves out a deleted file and lints its importers", async () => {
    files = files.filter((f) => f !== `${APP}/rule.ts`);
    expect(await reach(`${APP}/rule.ts`)).toEqual({ files: [`${APP}/second.ts`], own: 0 });
  });

  it("lints nothing for a diff with no code", async () => {
    expect(await reach("docs/x.md", "ops/x.sh")).toEqual({ files: [], own: 0 });
  });

  it.each([
    "eslint.config.js",
    "scripts/eslint/ceilings/x.json",
    "tsconfig.eslint.json",
    "packages/data/tsconfig.json",
    "package.json",
    "apps/web/package.json",
    "pnpm-lock.yaml",
    "apps/web/app/env.d.ts",
  ])("lints every file when the diff touches %s", async (path) => {
    expect((await reach(`${APP}/rule.ts`, path)).why).toContain(path);
  });

  it("lints every file when a changed one declares global types, or a package import can't be resolved", async () => {
    write(`${APP}/global.ts`, "declare global {\n  interface Window { x: 1 }\n}\nexport {};\n");
    expect((await reach(`${APP}/global.ts`)).why).toContain(`${APP}/global.ts`);
    write(`${APP}/lost.ts`, `import { x } from "@caretook/data/gone";\nexport const y = x;\n`);
    expect((await reach(`${APP}/rule.ts`)).why).toContain("@caretook/data/gone");
  });
});
