import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { ASSEMBLY, ENTRIES, isChecked, mayImport, sideOf } from "./platform-map.mjs";

// The platform map (platform-map.mjs): its lookup, who may import whom, and its entries.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

it("gives a file the side of its longest entry", () => {
  expect(sideOf("packages/auth/src/emails.ts")).toBe("platform");
  expect(sideOf("packages/auth/src/connectors.ts")).toBe("caretook");
  expect(sideOf("packages/auth/src/index.ts")).toBe("assembly");
  // Folder inside folder: shared, the product's, then shared again.
  expect(sideOf("packages/data/src/db/client.ts")).toBe("shared");
  expect(sideOf("packages/data/src/db/schema/todos/todo.ts")).toBe("caretook");
  expect(sideOf("packages/data/src/db/schema/core/columns.ts")).toBe("shared");
});

it("gives a file with no entry to the product", () => {
  expect(sideOf("packages/data/src/services/aNewService.ts")).toBe("caretook");
  expect(sideOf("apps/web/app/routes/sign-in.tsx.bak")).toBe("caretook");
});

it("lets each side import only what it may", () => {
  const sides = ["platform", "shared", "assembly", "one", "two"];
  const allowed = Object.fromEntries(sides.map((from) => [from, sides.filter((to) => mayImport(from, to))]));
  expect(allowed).toEqual({
    platform: ["platform", "shared", "assembly"],
    shared: ["shared", "assembly"],
    assembly: sides,
    one: ["platform", "shared", "assembly", "one"],
    two: ["platform", "shared", "assembly", "two"],
  });
});

it("checks source, not tests, their helpers or seeds", () => {
  expect(isChecked("packages/auth/src/emails.ts")).toBe(true);
  expect(isChecked("apps/web/app/routes/sign-in.tsx")).toBe(true);
  for (const path of [
    "packages/auth/src/emails.test.ts",
    "apps/web/app/routes/admin/adminWorld.tsx",
    "packages/notifications/src/testing.ts",
    "apps/web/app/env.d.ts",
    "packages/data/src/db/seeds/users.ts",
    "packages/data/scripts/migrate.ts",
  ])
    expect(isChecked(path), path).toBe(false);
});

it("lists only what is there, once, and says why a file is left outside", () => {
  const files = execFileSync("git", ["ls-files", "packages", "apps/web/app"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .trim()
    .split("\n");
  const paths = ENTRIES.map(({ path }) => path);
  const isThere = (/** @type {string} */ path) =>
    path.endsWith("/") ? files.some((file) => file.startsWith(path)) : files.includes(path);
  expect(paths.filter((path) => !isThere(path))).toEqual([]);
  expect(paths.filter((path, i) => paths.indexOf(path) !== i)).toEqual([]);
  expect(ASSEMBLY.filter(({ reason }) => !reason.trim())).toEqual([]);
});
