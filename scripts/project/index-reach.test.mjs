// index-reach.mjs: a change to a module behind an index keeps the integration tests that
// take it, and keeps today's selection (a `why`) when it can't be sure. A fixture repo in
// a throwaway folder: two services behind two indexes, and tests that take them each way.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { indexDiff, narrowIndexTests } from "./index-reach.mjs";

const SRC = "packages/data/src";
const RULES = `${SRC}/domain/rules.ts`;
const SERVICES = `${SRC}/services/index.ts`;
const TAGS = `${SRC}/services/tagService.ts`;
const TESTS = {
  /** Takes the rule's name straight from the package's index. */
  direct: `${SRC}/direct.int.test.ts`,
  /** Takes a service that uses the rule. */
  service: `${SRC}/service.int.test.ts`,
  /** Takes every service. */
  all: `${SRC}/all.int.test.ts`,
  /** Takes another service, and nothing of the rule's. */
  other: `${SRC}/other.int.test.ts`,
};
const RELATED = Object.values(TESTS);
const USERS = [TESTS.direct, TESTS.service, TESTS.all];

const TREE = {
  "vitest.config.ts": `const integrationProject = () => ({ test: { setupFiles: ["./packages/data/test/setup.ts"] } });\n`,
  "packages/data/test/setup.ts": "export {};\n",
  "packages/data/package.json": JSON.stringify({
    name: "@caretook/data",
    exports: { ".": "./src/index.ts" },
  }),
  [`${SRC}/index.ts`]: `export * from "./domain";\nexport * from "./services";\n`,
  [`${SRC}/domain/index.ts`]: `export * from "./rules";\nexport * from "./words";\n`,
  [RULES]: "export const VERSION = 1;\n",
  [`${SRC}/domain/words.ts`]: "export const WORDS = [1];\n",
  [SERVICES]: `import * as legalService from "./legalService";\nexport { legalService };\nimport * as tagService from "./tagService";\nexport { tagService };\n`,
  [`${SRC}/services/legalService.ts`]: `import { VERSION } from "../domain";\nexport const accept = () => VERSION;\n`,
  [TAGS]: `import { WORDS } from "../domain";\nexport const tag = () => WORDS;\n`,
  [TESTS.direct]: `import { VERSION } from "@caretook/data";\nVERSION;\n`,
  [TESTS.service]: `import { legalService } from "@caretook/data";\nlegalService.accept();\n`,
  [TESTS.all]: `import * as services from "./services";\nObject.values(services);\n`,
  [TESTS.other]: `import { tagService } from "@caretook/data";\ntagService.tag();\n`,
};

let root;
const write = (files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "index-reach-"));
  write(TREE);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** What a change to `file` keeps: its text was `before`, the tree holds what it is now. */
const narrow = (file, before = "export const VERSION = 0;\n", extra = {}) =>
  narrowIndexTests({ changed: [file], before: new Map([[file, before]]), related: RELATED, ...extra }, root);

describe("index-reach.mjs", () => {
  it("keeps the tests that take the changed module by name, through a service or whole, and drops the rest", async () => {
    expect(await narrow(RULES)).toEqual({ kept: USERS });
  });

  it("keeps the tests Vitest names for files it doesn't follow", async () => {
    const diff = { changed: [RULES, "apps/x.ts"], rest: [TESTS.other] };
    expect(await narrow(RULES, undefined, diff)).toEqual({ kept: RELATED });
  });

  it.each([
    ["an index with a statement of its own is followed whole", `${SRC}/domain/index.ts`, "load();"],
    ["a module that acts as it loads is kept by every test that loads it", RULES, "register(VERSION);"],
    [
      "so is one a bystander uses as it loads",
      `${SRC}/domain/words.ts`,
      `import { VERSION } from "./rules";\nregister(VERSION);`,
    ],
    ["and one in an import cycle", RULES, `export * as self from "./rules";`],
  ])("%s", async (_rule, file, line) => {
    write({ [file]: `${TREE[file]}${line}\n` });
    expect(await narrow(RULES)).toEqual({ kept: RELATED });
  });

  it("an act, or a load of a module that acts, that the change took away keeps the tests that loaded it", async () => {
    expect(await narrow(RULES, "export const VERSION = 1;\nregister(VERSION);\n")).toEqual({ kept: RELATED });
    write({ [`${SRC}/domain/startup.ts`]: "register();\n" });
    const before = `import "./startup";\nexport const VERSION = 1;\n`;
    expect(await narrow(RULES, before)).toEqual({ kept: RELATED });
  });

  describe("a module whose change can be told apart, by the names taken", () => {
    const EXTRA = "export const EXTRA = 2;\n";
    // The other service takes the new name; the "all" test takes every service.
    beforeEach(() => write({ [TAGS]: TREE[TAGS].replace("{ WORDS }", "{ WORDS, EXTRA }") }));

    it("an added export keeps only the tests that take it", async () => {
      write({ [RULES]: `${TREE[RULES]}${EXTRA}` });
      expect(await narrow(RULES, TREE[RULES])).toEqual({ kept: [TESTS.all, TESTS.other] });
    });

    it("so does an index that adds an `export *`", async () => {
      const index = `${SRC}/domain/index.ts`;
      const extra = `${SRC}/domain/extra.ts`;
      write({ [index]: `${TREE[index]}export * from "./extra";\n`, [extra]: EXTRA });
      const before = new Map([
        [index, TREE[index]],
        [extra, null],
      ]);
      expect(await narrowIndexTests({ changed: [index, extra], before, related: RELATED }, root)).toEqual({
        kept: [TESTS.all, TESTS.other],
      });
    });

    it("a changed declaration keeps the importers of each export that uses it", async () => {
      const rules = (base) => `const BASE = ${base};\nexport const VERSION = BASE;\n${EXTRA}`;
      write({ [RULES]: rules(1) });
      expect(await narrow(RULES, rules(0))).toEqual({ kept: USERS });
    });

    it("a declaration moved among the others keeps the importers of each export that uses it", async () => {
      const helper = "const helper = () => 1;\n";
      const rules = `${TREE[RULES]}export const EXTRA = () => helper();\n`;
      write({ [RULES]: `${rules}${helper}` });
      expect(await narrow(RULES, `${helper}${rules}`)).toEqual({ kept: [TESTS.all, TESTS.other] });
    });

    it("an added export that acts as it loads keeps today's selection", async () => {
      write({ [RULES]: `${TREE[RULES]}${EXTRA}export const MORE = register();\n` });
      expect(await narrow(RULES, TREE[RULES])).toEqual({ kept: RELATED });
    });

    it("so does a module in an import cycle", async () => {
      const before = `import { WORDS } from "./words";\n${TREE[RULES]}export const both = () => WORDS;\n`;
      write({
        [`${SRC}/domain/words.ts`]: `import { VERSION } from "./rules";\nexport const WORDS = [VERSION];\n`,
        [RULES]: `${before}${EXTRA}`,
      });
      expect(await narrow(RULES, before)).toEqual({ kept: RELATED });
    });
  });

  describe("a namespace read only by its members takes those members", () => {
    const UNTAG = "export const untag = () => 0;\n";
    const untagger = `${SRC}/untagger.int.test.ts`;
    const diff = { related: [...RELATED, untagger] };
    beforeEach(() =>
      write({
        [TAGS]: `${TREE[TAGS]}${UNTAG}`,
        [untagger]: `import { tagService } from "@caretook/data";\ntagService.untag();\n`,
      }),
    );
    const untag = () => narrow(TAGS, `${TREE[TAGS]}export const untag = () => 1;\n`, diff);

    it("a change to one member drops the tests reading only others", async () => {
      expect(await untag()).toEqual({ kept: [TESTS.all, untagger] });
    });

    // Through its own services index, the service is in an import cycle: every test that loads it.
    it.each([
      [
        "by its namespace",
        `import * as tagService from "./tagService";`,
        [TESTS.service, TESTS.all, untagger],
      ],
      ["through the services index", `import { tagService } from ".";`, [...RELATED, untagger]],
    ])("a service reading the changed member %s keeps the tests taking it", async (_how, line, kept) => {
      const legal = `${SRC}/services/legalService.ts`;
      write({ [legal]: `${line}\n${TREE[legal]}export const drop = () => tagService.untag();\n` });
      expect(await untag()).toEqual({ kept });
    });

    it("a namespace used whole takes every member", async () => {
      write({ [TESTS.other]: `${TREE[TESTS.other]}export const all = tagService;\n` });
      expect(await untag()).toEqual({ kept: [TESTS.all, TESTS.other, untagger] });
    });
  });

  it("a test that runs another program is kept: its imports don't say what it uses", async () => {
    write({ [TESTS.other]: `import { execFileSync } from "node:child_process";\n${TREE[TESTS.other]}` });
    expect(await narrow(RULES)).toEqual({ kept: RELATED });
  });

  it("a module no test takes keeps one that loads it", async () => {
    write({ [`${SRC}/domain/index.ts`]: `${TREE[`${SRC}/domain/index.ts`]}export * from "./unused";\n` });
    const unused = `${SRC}/domain/unused.ts`;
    write({ [unused]: "export const UNUSED = 1;\n" });
    expect((await narrow(unused, "export const UNUSED = 0;\n")).kept).toHaveLength(1);
  });

  it.each([
    ["a computed import()", TAGS, "export const load = (name) => import(name);"],
    [
      "a name no module behind the index exports",
      TAGS,
      `import { GONE } from "../domain";\nexport { GONE };`,
    ],
    [
      "a name taken from a changed module that doesn't declare it",
      TAGS,
      `import { GONE } from "../domain/rules";\nexport { GONE };`,
    ],
  ])("%s keeps today's selection", async (_kind, file, line) => {
    write({ [file]: `${TREE[file]}${line}\n` });
    expect(await narrow(RULES)).toHaveProperty("why");
  });

  it("a test Vitest names that the graph doesn't reach keeps today's selection", async () => {
    const apart = `${SRC}/apart.int.test.ts`;
    write({ [apart]: "export {};\n" });
    expect(await narrow(RULES, undefined, { related: [...RELATED, apart] })).toHaveProperty("why");
  });

  it("a diff with no package module but tests isn't one to narrow", () => {
    expect(indexDiff([TESTS.direct, "apps/x.ts", `${SRC}/db/migrations/0001.sql`])).toBe(false);
    expect(indexDiff([RULES])).toBe(true);
  });
});
