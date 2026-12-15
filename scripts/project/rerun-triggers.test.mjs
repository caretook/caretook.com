// rerun-triggers.mjs: which rerun triggers' changes a check can leave out of `vitest
// --changed`. A wrong "left" is a false green: a change that alters test runs picks none.
import { describe, expect, it } from "vitest";
import { isTrigger, verdict } from "./rerun-triggers.mjs";

const pkg = (over) =>
  JSON.stringify({ name: "x", scripts: { test: "vitest" }, dependencies: { zod: "4.0.0" }, ...over });
const config = ({ include = `["a/**/*.test.ts"]`, workers = 2, deps = `["qrcode"]` } = {}) =>
  `export default defineConfig({ optimizeDeps: { include: ${deps} }, test: { projects: [\n` +
  `  { test: { name: "a", include: ${include}, maxWorkers: ${workers} } },\n]}});\n`;

describe("rerun-triggers.mjs", () => {
  it("names the triggers vitest.config.ts has: the workspace's package.json files and every Vite or Vitest config", () => {
    expect(
      [
        "package.json",
        "apps/web/package.json",
        "packages/data/package.json",
        "vitest.config.ts",
        "apps/web/vite.config.ts",
      ].every(isTrigger),
    ).toBe(true);
    expect(
      [
        "apps/docs/package.json",
        "tools/deploy/package.json",
        "packages/a/b/package.json",
        "x.config.ts",
      ].some(isTrigger),
    ).toBe(false);
  });

  it.each([
    [
      "a package.json's scripts",
      "package.json",
      pkg(),
      pkg({ scripts: { test: "vitest", jot: "tsx" } }),
      { left: "scripts" },
    ],
    ["a package.json's dependency", "package.json", pkg(), pkg({ dependencies: { zod: "4.1.0" } }), "kept"],
    [
      "a config's project include list and a comment",
      "vitest.config.ts",
      config(),
      `// Why.\n${config({ include: `["a/**/*.test.ts", "b/**"]` })}`,
      { left: "lists" },
    ],
    ["a config's other test option", "vitest.config.ts", config(), config({ workers: 3 }), "kept"],
    [
      "an include outside a project's test (optimizeDeps)",
      "vitest.config.ts",
      config(),
      config({ deps: `[]` }),
      "kept",
    ],
    [
      "a nested config's comment",
      "apps/web/vite.config.ts",
      config(),
      `// Why.\n${config()}`,
      { left: "comments" },
    ],
    [
      "a nested config's include list",
      "apps/web/vite.config.ts",
      config(),
      config({ include: `[]` }),
      "kept",
    ],
    ["an added config", "vitest.config.ts", null, config(), "kept"],
  ])("%s", async (_, file, before, after, expected) => {
    const v = await verdict(file, before, after);
    if (expected === "kept") expect(v).toHaveProperty("kept");
    else expect(v).toEqual(expected);
  });
});
