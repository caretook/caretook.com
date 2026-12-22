import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The kit installs into any app, so it imports nothing of one: no `~/`, no
// other workspace package, no translation library, and no package its
// package.json doesn't list. Its tests and test helpers may add the test
// runner's packages and Node's own modules.

const here = fileURLToPath(new URL(".", import.meta.url));
const manifest = JSON.parse(readFileSync(join(here, "package.json"), "utf8")) as {
  peerDependencies: Record<string, string>;
};
const LISTED = Object.keys(manifest.peerDependencies);
const TEST_ONLY = ["vitest", "vitest-browser-react", "react-dom", ...builtinModules.map((m) => `node:${m}`)];
const NEVER = [/^~\//, /^@caretook\//, /^i18next/, /^react-i18next/];

// Static ones start a line (so an example's words, "Import from …", aren't read as one); a dynamic one is `import("…")`.
const SPECIFIER =
  /^\s*(?:import|export)\s[^"';]*?from\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']/gm;

/** A module's import specifiers: static, type-only, re-exports, side-effect and dynamic. */
const specifiers = (source: string) => [...source.matchAll(SPECIFIER)].map((m) => m[1] ?? m[2] ?? m[3]!);

/** A specifier's package name (`@scope/name` or `name`), or null for a relative path. */
const packageOf = (spec: string) => {
  if (spec.startsWith(".") || spec.startsWith("/")) return null;
  if (spec.startsWith("node:")) return spec;
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
};

const isTest = (file: string) => /\.test\.tsx?$/.test(file) || file.startsWith("test/");

/** What a kit file may not import, each with why. */
export const refused = (file: string, source: string): string[] =>
  specifiers(source).flatMap((spec) => {
    if (NEVER.some((never) => never.test(spec))) return [`${file}: ${spec} (an app's)`];
    const name = packageOf(spec);
    if (name === null || LISTED.includes(name)) return [];
    if (isTest(file) && TEST_ONLY.includes(name)) return [];
    return [`${file}: ${spec} (not in package.json)`];
  });

const sources = (dir: string): string[] =>
  readdirSync(join(here, dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.(ts|tsx)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );

describe("the kit's boundary", () => {
  it("imports nothing of an app's, and only the packages it lists", () => {
    const files = [...sources("src"), ...sources("test")];
    expect(files.length).toBeGreaterThan(3);
    expect(
      files.flatMap((file) =>
        refused(relative(here, join(here, file)), readFileSync(join(here, file), "utf8")),
      ),
    ).toEqual([]);
  });

  it("refuses an app import, another workspace package, i18n and an unlisted package", () => {
    expect(refused("src/Button.tsx", 'import { x } from "~/lib/core/format";')).toHaveLength(1);
    expect(refused("src/Button.tsx", 'import type { T } from "@caretook/data/schema";')).toHaveLength(1);
    expect(refused("src/Button.tsx", 'import { useTranslation } from "react-i18next";')).toHaveLength(1);
    expect(refused("src/Button.tsx", 'import yjs from "yjs";')).toHaveLength(1);
    expect(refused("src/Button.tsx", 'import { expect } from "vitest";')).toHaveLength(1);
  });

  it("passes the kit's own files, its listed packages and, in tests, the test runner's", () => {
    expect(
      refused("src/Button.tsx", 'import { Link } from "react-router";\nimport { x } from "./styles";'),
    ).toEqual([]);
    expect(refused("src/Menu.tsx", 'import { Menu } from "react-aria-components";')).toEqual([]);
    expect(refused("src/Button.browser.test.tsx", 'import { page } from "vitest/browser";')).toEqual([]);
    // Words in an example aren't an import.
    expect(
      refused("src/gallery/sections/X.tsx", '<b label="Import from another group" to="?import" />'),
    ).toEqual([]);
  });
});
