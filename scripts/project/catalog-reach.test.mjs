// catalog-reach.mjs: a catalog-only diff keeps the integration tests its catalogs
// reach by the module graph, and keeps today's selection (a `why`) when it can't be
// sure. A fixture repo in a throwaway folder: two namespaces behind the shared index
// and the server's registry, and tests that reach them each way.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { catalogDiff, narrowCatalogTests } from "./catalog-reach.mjs";

const I18N = "packages/data/src/i18n";
const SERVICES = "packages/data/src/services";
const TESTS = {
  /** Binds only `visits`, through the shared index. */
  visits: `${SERVICES}/visits.int.test.ts`,
  /** Binds `notes` through the server registry's own export of it. */
  notes: `${SERVICES}/notes.int.test.ts`,
  /** Takes the registry's instance and asks it for `notes` by name. */
  byName: `${SERVICES}/byName.int.test.ts`,
  /** Takes the registry's instance and names no namespace. */
  plain: `${SERVICES}/plain.int.test.ts`,
  /** Takes the registry's list of every namespace. */
  list: `${SERVICES}/list.int.test.ts`,
  /** Binds `notes` and lists its keys. */
  iterates: `${SERVICES}/iterates.int.test.ts`,
  /** Asks the registry's instance for a `notes` key it computes. */
  computed: `${SERVICES}/computed.int.test.ts`,
};
const RELATED = Object.values(TESTS);

const TREE = {
  "vitest.config.ts": `const integrationProject = () => ({ test: { setupFiles: ["./packages/data/test/setup.ts"] } });\n`,
  "packages/data/test/setup.ts": "export {};\n",
  "packages/data/package.json": JSON.stringify({
    name: "@caretook/data",
    exports: {
      ".": "./src/index.ts",
      "./i18n": "./src/i18n/index.ts",
      "./i18n/server": "./src/i18n/server.ts",
    },
  }),
  [`${I18N}/namespace.ts`]: "export const defineNamespace = (ns, text) => ({ ns, text });\n",
  [`${I18N}/en/visits.ts`]: `import { defineNamespace } from "../namespace";\nexport const visits = defineNamespace("visits", { title: "Visits" });\n`,
  [`${I18N}/en/notes.ts`]: `import { defineNamespace } from "../namespace";\nexport const notes = defineNamespace("notes", { title: "Notes" });\n`,
  [`${I18N}/es/notes.ts`]: `export const notes = { ns: "notes", reviewed: false, text: { title: "Notas" } };\n`,
  [`${I18N}/es/list.ts`]: `import { notes } from "./notes";\nexport default [notes];\n`,
  [`${I18N}/index.ts`]: `export { visits } from "./en/visits";\nexport { notes } from "./en/notes";\nexport const load = () => import("./es/list");\n`,
  [`${I18N}/server.ts`]: `import { visits } from "./en/visits";\nimport { notes } from "./en/notes";\nimport list from "./es/list";\nexport const ENGLISH = [visits, notes];\nexport const TRANSLATIONS = list;\nexport const serverText = () => ({ t: (key) => key, all: [...ENGLISH, ...TRANSLATIONS] });\nexport { notes };\n`,
  [`${SERVICES}/visitText.ts`]: `import { visits } from "@caretook/data/i18n";\nexport const visitTitle = () => visits.text.title;\n`,
  [TESTS.visits]: `import { visitTitle } from "./visitText";\nvisitTitle();\n`,
  [TESTS.notes]: `import { notes } from "@caretook/data/i18n/server";\nnotes.text.title;\n`,
  [TESTS.byName]: `import { serverText } from "../i18n/server";\nserverText().t("notes:title");\n`,
  [TESTS.plain]: `import { serverText } from "../i18n/server";\nserverText();\n`,
  [TESTS.list]: `import { ENGLISH } from "../i18n/server";\nENGLISH.length;\n`,
  [TESTS.iterates]: `import { notes } from "@caretook/data/i18n";\nObject.keys(notes.text);\n`,
  [TESTS.computed]: `import { serverText } from "../i18n/server";\nconst key = "title";\nserverText().t(\`notes:\${key}\`);\n`,
};

let root;
const write = (files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "catalog-reach-"));
  write(TREE);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("catalog-reach.mjs", () => {
  it.each([
    [`${I18N}/en/notes.ts`, [TESTS.notes, TESTS.byName, TESTS.list, TESTS.iterates, TESTS.computed]],
    [`${I18N}/es/notes.ts`, [TESTS.notes, TESTS.byName, TESTS.list, TESTS.iterates, TESTS.computed]],
    [`${I18N}/en/visits.ts`, [TESTS.visits, TESTS.list]],
  ])(
    "a diff of only %s keeps the tests that bind it, ask for it by name or take every namespace",
    async (catalog, kept) => {
      // Docs beside the catalog, under packages/ too, don't stop the narrowing.
      const diff = [catalog, "docs/x.md", `${I18N}/REVIEW.md`];
      expect(await narrowCatalogTests(diff, RELATED, root)).toEqual({ kept });
    },
  );

  // Added keys: `notes` with a `body` beside its `title`, in English and Spanish.
  const EN = `${I18N}/en/notes.ts`;
  const ES = `${I18N}/es/notes.ts`;
  const enNotes = (text) =>
    `import { defineNamespace } from "../namespace";\nexport const notes = defineNamespace("notes", ${text});\n`;
  const esNotes = (text) => `export const notes = { ns: "notes", reviewed: false, text: ${text} };\n`;
  const withBody = () =>
    write({
      [EN]: enNotes(`{ title: "Notes", body: { one: "Body" } }`),
      [ES]: esNotes(`{ title: "Notas", body: { one: "Cuerpo" } }`),
    });
  const at = (files) => new Map(files.map((f) => [f, TREE[f]]));

  it("a key added in English and Spanish keeps only the tests that may read the catalog whole", async () => {
    withBody();
    // Not those that read a string from it, by binding or by name.
    expect(await narrowCatalogTests([EN, ES], RELATED, root, at([EN, ES]))).toEqual({
      kept: [TESTS.list, TESTS.iterates, TESTS.computed],
    });
  });

  it.each([
    ["the subtree holding the added key", `"body"`, true],
    ["a sibling subtree", `"title"`, false],
    ["a computed key", "key", true],
  ])(
    "a getResource of %s beside an added key keeps its test only when it may read that key",
    async (_kind, key, keeps) => {
      withBody();
      const test = `${SERVICES}/resource.int.test.ts`;
      write({
        [test]: `import { serverText } from "../i18n/server";\nconst key = "body";\nserverText().i18n.getResource("en", "notes", ${key});\n`,
      });
      const { kept } = /** @type {{ kept: string[] }} */ (
        await narrowCatalogTests([EN, ES], [...RELATED, test], root, at([EN, ES]))
      );
      expect(kept.includes(test)).toBe(keeps);
    },
  );

  it("a key added beside a changed value keeps what the changed value keeps", async () => {
    withBody();
    const VISITS = `${I18N}/en/visits.ts`;
    write({ [VISITS]: TREE[VISITS].replace('"Visits"', '"Visits and stays"') });
    expect(await narrowCatalogTests([EN, ES, VISITS], RELATED, root, at([EN, ES, VISITS]))).toEqual({
      kept: [TESTS.visits, TESTS.list, TESTS.iterates, TESTS.computed],
    });
  });

  it.each([
    [
      "a Spanish key added alone, in English's place",
      {},
      { [ES]: esNotes(`{ title: "Notas", body: "Cuerpo" }`) },
    ],
    ["a key removed", { [EN]: enNotes(`{ title: "Notes", body: "Body" }`) }, {}],
    [
      "keys moved",
      { [EN]: enNotes(`{ body: "Body", title: "Notes" }`) },
      { [EN]: enNotes(`{ title: "Notes", body: "Body", foot: "Foot" }`) },
    ],
    [
      "a spread",
      { [EN]: enNotes(`{ ...{ title: "Notes" } }`) },
      { [EN]: enNotes(`{ ...{ title: "Notes" }, body: "Body" }`) },
    ],
    ["a computed key", {}, { [EN]: enNotes(`{ title: "Notes", ["body"]: "Body" }`) }],
  ])("%s keeps today's selection", async (_kind, was, now) => {
    write(now);
    const diff = [EN, ES].filter((f) => f in was || f in now);
    const before = new Map(diff.map((f) => [f, was[f] ?? TREE[f]]));
    const today = await narrowCatalogTests(diff, RELATED, root);
    expect(today).toHaveProperty("kept");
    expect(await narrowCatalogTests(diff, RELATED, root, before)).toEqual(today);
  });

  it("Markdown under packages/ alone is no catalog diff", () => {
    expect(catalogDiff([`${I18N}/REVIEW.md`])).toBe(false);
  });

  it("a catalog beside Markdown and a service change keeps today's selection", async () => {
    const result = await narrowCatalogTests(
      [`${I18N}/en/notes.ts`, `${I18N}/REVIEW.md`, `${SERVICES}/visitText.ts`],
      RELATED,
      root,
    );
    expect(result).toHaveProperty("why");
  });

  it.each([
    ["a JSON import", `import data from "./data.json";`],
    ["a ?raw import", `import raw from "../i18n/en/notes.ts?raw";`],
    ["a require()", `const notes = require("../i18n/en/notes");`],
    ["an import.meta.glob", `const all = import.meta.glob("../i18n/en/*.ts");`],
    ["a computed import()", `const load = (name) => import(name);`],
    ["an import it can't resolve", `import { gone } from "@caretook/data/gone";`],
    ["a read of every namespace", `export const all = (text) => text.getDataByLanguage("es");`],
  ])("%s on a test's path keeps today's selection", async (_kind, line) => {
    write({ [`${SERVICES}/visitText.ts`]: `${TREE[`${SERVICES}/visitText.ts`]}${line}\n` });
    const result = await narrowCatalogTests([`${I18N}/en/notes.ts`], RELATED, root);
    expect(result).toHaveProperty("why");
  });

  it("a test Vitest names that the graph doesn't reach keeps today's selection", async () => {
    const other = `${SERVICES}/other.int.test.ts`;
    write({ [other]: "export {};\n" });
    const result = await narrowCatalogTests([`${I18N}/en/notes.ts`], [...RELATED, other], root);
    expect(result).toHaveProperty("why");
  });

  it("a change to a list of translations, which names no namespace, keeps today's selection", async () => {
    expect(await narrowCatalogTests([`${I18N}/es/list.ts`], RELATED, root)).toHaveProperty("why");
  });
});
