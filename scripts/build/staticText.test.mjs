import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

import { GROUP_FILES, staticText } from "./staticText.mjs";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const { textIn } = JSON.parse(readFileSync(new URL("./budget.json", import.meta.url), "utf8"));

describe("the text the app's first loads import (budget.json's textIn)", () => {
  // Two branches can each keep to the budget and their merge not: one's frame
  // file imports a module the other makes import a page's text.
  it.each(Object.entries(GROUP_FILES))("%s imports only its own namespaces", (group, files) => {
    const text = staticText(repo, files);
    const over = [...text].filter(([name]) => !textIn[group].includes(name));
    expect(
      over.map(([name, path]) => `${name}: ${path.join(" > ")}`),
      "a page's text loads with every page: move what the first load needs into a module without it",
    ).toEqual([]);
    // The walk got somewhere: each group's files read the common words.
    expect(text.has("common")).toBe(true);
  });
});

describe("staticText", () => {
  const root = mkdtempSync(join(tmpdir(), "static-text-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, code) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), code);
  };

  it("follows static imports and re-exports to the text, not import() or types", () => {
    for (const name of ["pages", "lazy", "typed"]) write(`packages/data/src/i18n/en/${name}.ts`, "");
    const app = "apps/web/app";
    write(
      `${app}/frame.tsx`,
      [
        `import "./app.css?url";`,
        `import type { T } from "./typed";`,
        `import { flow } from "~/lib";`,
        `const later = () => import("./later");`,
      ].join("\n"),
    );
    write(`${app}/lib/index.ts`, `export { flow } from "./flow";`);
    write(`${app}/lib/flow.ts`, `import { createText, pages as p, type typed } from "@caretook/data/i18n";`);
    write(`${app}/typed.ts`, `import { typed } from "@caretook/data/i18n";`);
    write(`${app}/later.tsx`, `import { lazy } from "@caretook/data/i18n";`);
    expect([...staticText(root, ["frame.tsx"])]).toEqual([["pages", ["frame.tsx", "lib/index.ts", "lib/flow.ts"]]]);
  });
});
