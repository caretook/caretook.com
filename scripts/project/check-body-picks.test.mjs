// check-body.sh: which tests it picks for a diff (check-body.test.mjs has the steps themselves).
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HERE, root, body, UNIT, ALL, REAL_GIT, git, runs, afterStatic } from "./check-body-world.mjs";

describe("check-body.sh takes the help site's .mdx pages as Markdown (B-2181)", () => {
  const PAGE = "apps/docs/src/content/docs/start/welcome.mdx";
  const GUARD = "scripts/build/planRefs.test.mjs";
  const HELP_TESTS =
    "apps/docs/src/lib/links.test.mjs apps/web/app/lib/app-shell/helpPages.test.ts apps/web/app/lib/app-shell/helpWords.test.ts";
  beforeAll(() => {
    mkdirSync(join(root, "apps/docs/src/content/docs/start"), { recursive: true });
    writeFileSync(join(root, PAGE), "");
  });
  afterAll(() => rmSync(join(root, "apps"), { recursive: true, force: true }));

  it("a diff of apps/docs pages, Markdown beside them or not, runs Prettier on them, the guards, the tests that read the pages, the lint and the docs budget (B-2877)", () => {
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", {
        STUB_DIFF: `${PAGE},apps/docs/src/content/docs/start/gone.mdx,docs/x.md`,
      });
      expect(r.status).toBe(0);
      expect(r.ran).toEqual([
        `exec prettier --write --list-different ${PAGE}`,
        `exec vitest run --project project:unit --project server:unit --project web:unit ${GUARD} ${HELP_TESTS}`,
        "docs:budget",
      ]);
    }
  });

  it("a deleted page alone runs the tests that read the pages; a diff of .md files alone doesn't", () => {
    const gone = body(["slice", "base"], "", { STUB_DIFF: "apps/docs/src/content/docs/start/gone.mdx" });
    expect(gone.ran.join("\n")).toContain(HELP_TESTS);
    const prose = body(["slice", "base"], "", { STUB_DIFF: "docs/x.md" });
    expect(prose.ran).toContain(`exec vitest run --project project:unit ${GUARD}`);
  });

  it("an .mdx page beside code, or an .mdx outside apps/docs, runs the whole check", () => {
    expect(afterStatic(body(["slice", "base"], "", { STUB_DIFF: `${PAGE},ops/x.ts` }))).toEqual([
      UNIT,
      "docs:budget",
    ]);
    expect(afterStatic(body(["slice", "base"], "", { STUB_DIFF: "ops/page.mdx" }))).toEqual([
      UNIT,
      "docs:budget",
    ]);
  });
});

describe("check-body.sh picks no test for a package file whose comments alone changed (B-2115)", () => {
  const TABLE = "packages/data/src/db/schema/notes/note.ts";
  const RULES = "packages/data/src/domain/rules.ts";
  const APP = "apps/server/cron.ts";
  const EXPORT = "packages/data/src/services/accountExport.int.test.ts";
  const PICKS = {
    STUB_GIT: REAL_GIT,
    STUB_PICKS: JSON.stringify({
      [TABLE]: "table.int.test.ts",
      [RULES]: "rules.int.test.ts",
      [APP]: "app.int.test.ts",
    }),
  };
  const write = (file, text) => {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const commit = (message) => {
    git("add", "packages", "apps");
    git("commit", "-q", "--no-gpg-sign", "-m", message);
  };
  const integration = (r) => runs(r).filter((c) => c.includes("--project integration"));
  beforeEach(() => {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(join(HERE, "../../node_modules/typescript"), join(root, "node_modules/typescript"));
    for (const file of [TABLE, RULES, APP]) write(file, "// One.\nexport const A = 1;\n");
    write(EXPORT, "");
    git("init", "-q");
    commit("base");
    git("tag", "base");
  });
  afterEach(() => {
    for (const f of [".git", "apps", "packages", "node_modules"])
      rmSync(join(root, f), { recursive: true, force: true });
  });

  it("a comment-only diff runs no related test, nor the companions its path would add", () => {
    write(TABLE, "// Two.\nexport const A = 1;\n");
    commit("comment");
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", PICKS);
      expect(r.status).toBe(0);
      expect(integration(r)).toEqual([]);
      expect(r.out.split("\n")[0]).toMatch(/the 0 integration tests .*1 file\(s\) under packages\//);
    }
  });

  it("a comment beside a code change runs the tests that change picks, and an app file's", () => {
    write(TABLE, "// Two.\nexport const A = 1;\n");
    write(RULES, "// One.\nexport const A = 2;\n");
    write(APP, "// Two.\nexport const A = 1;\n");
    commit("both");
    for (const mode of ["slice", "quick"])
      // The fixture has no vitest.config.ts, so the module graph can't be sure: all the tests picked run.
      expect(integration(body([mode, "base"], "", PICKS))).toEqual([
        "exec vitest run --project integration app.int.test.ts rules.int.test.ts",
      ]);
  });

  it("a directive comment is code", () => {
    write(TABLE, "// One.\n// @ts-expect-error\nexport const A = 1;\n");
    commit("directive");
    const r = body(["slice", "base"], "", { ...PICKS, STUB_DIFF: TABLE });
    expect(integration(r)).toEqual([`exec vitest run --project integration ${EXPORT} table.int.test.ts`]);
  });
});

describe("check-body.sh narrows a package change to the tests that use it (B-2115)", () => {
  const RULES = "packages/data/src/domain/rules.ts";
  const reader = () => join(root, "scripts/project/index-reach.mjs");
  // The reader's verdict, faked; it passes on the tests Vitest names for the files it leaves.
  beforeEach(() =>
    writeFileSync(
      reader(),
      `import { readFileSync } from "node:fs";
const [mode, , rest] = process.argv.slice(2);
if (mode === "--rest") console.log("apps/server/cron.ts");
else if (mode !== "--probe") console.log(process.env.STUB_REACH + readFileSync(rest, "utf8"));
`,
    ),
  );
  afterEach(() => copyFileSync(join(HERE, "index-reach.mjs"), reader()));

  it("runs the kept tests alone, and its opening line says how many", () => {
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", {
        STUB_DIFF: `${RULES},apps/server/cron.ts`,
        STUB_RELATED: "app.int.test.ts",
        STUB_REACH: "narrowed 2 211\nrules.int.test.ts\n",
      });
      expect(r.status).toBe(0);
      expect(runs(r).filter((c) => c.includes("--project integration"))).toEqual([
        `exec vitest run --project integration rules.int.test.ts app.int.test.ts`,
      ]);
      expect(r.out.split("\n")[0]).toMatch(
        /of the 211 integration tests related to the diff the 2 .*narrowed/,
      );
    }
  });

  it("runs today's selection and says why when the graph can't be sure", () => {
    const r = body(["quick", "base"], "", {
      STUB_DIFF: RULES,
      STUB_REACH: "whole the module graph can't be sure: a require() import in x.ts",
    });
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toContain(
      "exec vitest run --changed base --passWithNoTests --project integration",
    );
    expect(r.err).toMatch(/Not narrowed .*a require\(\) import in x\.ts/);
  });
});

describe("check-body.sh bounds the related integration tests, nearest the change first (B-2317)", () => {
  const LIB = "apps/web/app/lib";
  const DIFF = `${LIB}/rules.ts,${LIB}/x.int.test.ts`;
  const RELATED = [
    "apps/server/a.int.test.ts",
    `${LIB}/rules.int.test.ts`,
    `${LIB}/x.int.test.ts`,
    "apps/server/b.int.test.ts",
  ].join();
  const integration = (r) => runs(r).filter((c) => c.includes("--project integration"));

  it("a quick check past the bound runs the changed test and the nearest by name, and names the rest", () => {
    const r = body(["quick", "base"], "", {
      STUB_DIFF: DIFF,
      STUB_RELATED: RELATED,
      CARETOOK_CHECK_INT_BOUND: "2",
    });
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([
      `exec vitest run --project integration ${LIB}/x.int.test.ts ${LIB}/rules.int.test.ts`,
    ]);
    expect(r.out).toMatch(/relates 4 integration tests, past the bound of 2 .*runs 2 of them/);
    expect(r.out).toMatch(
      /leaves these 2 to the landing's CI tier:\n {2}apps\/server\/a\.int\.test\.ts\n {2}apps\/server\/b\.int\.test\.ts\n/,
    );
  });

  it("a slice check past the bound runs the kept ones with its own files, in one run", () => {
    const r = body(["slice", "base"], "", {
      STUB_DIFF: DIFF,
      STUB_RELATED: RELATED,
      CARETOOK_CHECK_INT_BOUND: "2",
    });
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([
      `exec vitest run --project integration ${LIB}/x.int.test.ts ${LIB}/rules.int.test.ts`,
    ]);
    expect(r.out).toMatch(/leaves these 2/);
  });

  it("never drops a changed test file, even past a bound of 0", () => {
    const r = body(["quick", "base"], "", {
      STUB_DIFF: DIFF,
      STUB_RELATED: RELATED,
      CARETOOK_CHECK_INT_BOUND: "0",
    });
    expect(integration(r)).toEqual([`exec vitest run --project integration ${LIB}/x.int.test.ts`]);
    expect(r.out).toMatch(/leaves these 3/);
  });

  it("within the bound, the check runs as it did and says nothing of it", () => {
    const r = body(["quick", "base"], "", { STUB_DIFF: DIFF, STUB_RELATED: RELATED });
    expect(integration(r)).toEqual([
      "exec vitest run --changed base --passWithNoTests --project integration",
    ]);
    expect(r.out).not.toMatch(/past the bound/);
  });
});

describe("check-body.sh runs the unit tests near the diff", () => {
  const LIB = "near/lib";
  const READER = "near/guard.test.ts";
  const UNITS = [
    `${LIB}/rules.test.ts`,
    `${LIB}/x.test.ts`,
    `${LIB}/far.test.ts`,
    "near/other.test.ts",
    READER,
  ];
  const env = {
    STUB_DIFF: `${LIB}/rules.ts,${LIB}/x.test.ts`,
    STUB_UNITS: UNITS.join(),
    STUB_RELATED_UNIT: [`${LIB}/far.test.ts`, `${LIB}/rules.test.ts`].join(),
  };
  beforeAll(() => {
    mkdirSync(join(root, LIB), { recursive: true });
    for (const f of UNITS) writeFileSync(join(root, f), "");
    writeFileSync(join(root, READER), 'import { readFileSync } from "node:fs";\n');
  });
  afterAll(() => rmSync(join(root, "near"), { recursive: true, force: true }));
  const unit = (r) => afterStatic(r)[0];

  it("runs the diff's own, the related and the reading ones, and counts them", () => {
    const counts = join(root, "counts");
    for (const mode of ["slice", "quick"]) {
      const r = body([mode, "base"], "", { ...env, RISA_CHECK_COUNTS: counts });
      expect(r.status).toBe(0);
      expect(unit(r)).toBe(
        `${UNIT} ${[READER, `${LIB}/far.test.ts`, `${LIB}/rules.test.ts`, `${LIB}/x.test.ts`].join(" ")}`,
      );
      expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("4");
      expect(r.out.split("\n")[0]).toContain("the 4 unit tests near the diff or that read files");
    }
    rmSync(counts, { force: true });
  });

  it("past the bound keeps the own and reading ones and the nearest, and counts the rest", () => {
    const r = body(["slice", "base"], "", { ...env, CARETOOK_CHECK_UNIT_BOUND: "2" });
    expect(unit(r)).toBe(`${UNIT} ${[READER, `${LIB}/rules.test.ts`, `${LIB}/x.test.ts`].join(" ")}`);
    expect(r.out).toMatch(/\(1 more it relates, past the bound of 2, are left to the landing's CI tier\)/);
  });

  it("runs every unit test, and says so, when the diff or the related ones can't be listed", () => {
    for (const [fail, extra] of [
      ["", { STUB_DIFF: "!" }],
      ["--changed", {}],
    ]) {
      const r = body(["slice", "base"], fail, { ...env, ...extra });
      expect(r.status).toBe(0);
      expect(unit(r)).toBe(UNIT);
      expect(r.err).toMatch(/Every unit test: /);
    }
  });

  it("a full check still runs every test", () => {
    expect(afterStatic(body(["full", "base"], "", env))[0]).toBe(ALL);
  });
});

describe("check-body.sh leaves out a rerun trigger no test can tell (B-2182)", () => {
  const CONFIG = (lists, workers = 3) =>
    `const integrationProject = () => ({ test: { setupFiles: ["./packages/data/test/setup.ts"], maxWorkers: ${workers} } });\n` +
    `export default { test: { projects: [{ test: { name: "server:unit", include: ${lists} } }, integrationProject()] } };\n`;
  const PKG = (scripts, deps) => JSON.stringify({ name: "x", scripts, dependencies: deps }, null, 2);
  const EVERY = "every.int.test.ts"; // what Vitest's rerun of every test stands for here
  // The diff, for a `--changed` listing without the vcsProvider (when nothing is left out).
  const PICKS = (diff) => ({
    STUB_GIT: REAL_GIT,
    STUB_DIFF: diff,
    STUB_PICKS: JSON.stringify({ "package.json": EVERY, "vitest.config.ts": EVERY }),
  });
  const write = (file, text) => {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const commit = (message) => {
    git("add", "package.json", "vitest.config.ts", "packages", "apps");
    git("commit", "-q", "--no-gpg-sign", "-m", message);
  };
  const integration = (r) => runs(r).filter((c) => c.includes("--project integration"));
  beforeEach(() => {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(join(HERE, "../../node_modules/typescript"), join(root, "node_modules/typescript"));
    write("package.json", PKG({ test: "vitest" }, { zod: "4.0.0" }));
    write("vitest.config.ts", CONFIG(`["packages/api/src/**/*.test.ts"]`));
    write("packages/data/test/setup.ts", "");
    write("apps/docs/src/lib/device.mjs", "export const a = 1;\n");
    git("init", "-q");
    commit("base");
    git("tag", "base");
  });
  afterEach(() => {
    for (const f of [".git", "apps", "packages", "node_modules", "package.json", "vitest.config.ts"])
      rmSync(join(root, f), { recursive: true, force: true });
  });

  it("a package.json whose scripts alone changed picks no integration test; a dependency keeps every one", () => {
    write("package.json", PKG({ test: "vitest", "test:jot": "tsx run.ts" }, { zod: "4.0.0" }));
    commit("scripts");
    const r = body(["slice", "base"], "", PICKS("package.json"));
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([]);
    expect(r.err).toMatch(/Left out of the related tests: package\.json \(it changes only its scripts\)/);
    // A quick check's `--changed` run leaves it out the same way, through the vcsProvider.
    expect(integration(body(["quick", "base"], "", PICKS("package.json")))[0]).toMatch(
      /--experimental\.vcsProvider=/,
    );

    write("package.json", PKG({ test: "vitest", "test:jot": "tsx run.ts" }, { zod: "4.1.0" }));
    commit("dependency");
    const dep = body(["slice", "base"], "", PICKS("package.json"));
    expect(integration(dep)).toEqual([`exec vitest run --project integration ${EVERY}`]);
    expect(dep.err).toMatch(/Every test related: package\.json .*more than its scripts/);
  });

  it("a config whose project lists alone changed runs only the integration tests they take in, listed with the config as it was", () => {
    write(
      "vitest.config.ts",
      `// The lists.\n${CONFIG(`["packages/api/src/**/*.test.ts", "apps/docs/**/*.test.mjs"]`)}`,
    );
    write("packages/data/src/new.int.test.ts", "");
    commit("lists");
    const lists = {
      ...PICKS("vitest.config.ts"),
      STUB_INT_WAS: "old.int.test.ts",
      STUB_INT_NOW: "old.int.test.ts,packages/data/src/new.int.test.ts",
    };
    const r = body(["slice", "base"], "", lists);
    expect(r.status).toBe(0);
    expect(integration(r)).toEqual([
      "exec vitest run --project integration packages/data/src/new.int.test.ts",
    ]);
    expect(r.ran).toContainEqual(
      expect.stringMatching(/^exec vitest list --filesOnly --config \S+ --project integration$/),
    );
    expect(readdirSync(root).filter((f) => f.startsWith(".check-base."))).toEqual([]);
    const quick = integration(body(["quick", "base"], "", lists));
    expect(quick.at(-1)).toBe("exec vitest run --project integration packages/data/src/new.int.test.ts");
    // Unlisted, the config as it was can't say what the lists took in: every test.
    const unlisted = body(["slice", "base"], "--config", lists);
    expect(integration(unlisted)).toEqual([`exec vitest run --project integration ${EVERY}`]);
    expect(unlisted.err).toMatch(/Every test related: vitest\.config\.ts .*couldn't list/);
  });

  it("any other config change keeps every test, and the digest names it rather than an unreached module", () => {
    write("vitest.config.ts", CONFIG(`["packages/api/src/**/*.test.ts"]`, 4));
    write("apps/docs/src/lib/device.mjs", "export const a = 2;\n");
    commit("workers");
    const r = body(["slice", "base"], "", {
      ...PICKS("vitest.config.ts,apps/docs/src/lib/device.mjs"),
      STUB_ALL: `${EVERY},b.int.test.ts`,
    });
    expect(integration(r)).toEqual([`exec vitest run --project integration ${EVERY}`]);
    expect(r.err).toMatch(
      /Every test related: vitest\.config\.ts .*more than its projects' include and exclude lists/,
    );
    expect(r.out).toMatch(
      /reaches 1 of the 2 integration tests: vitest\.config\.ts makes Vitest rerun every test/,
    );
    expect(r.out).not.toMatch(/device\.mjs/);
  });

  it("the digest names the changed modules the related tests reach by the module graph, and no other", () => {
    write("apps/web/app/lib/shared.ts", "export const s = 2;\n");
    write("apps/docs/src/lib/device.mjs", "export const a = 2;\n");
    write(
      "packages/data/src/a.int.test.ts",
      `import { s } from "../../../apps/web/app/lib/shared.ts";\nexport { s };\n`,
    );
    const r = body(["slice", "base"], "", {
      STUB_DIFF: "apps/web/app/lib/shared.ts,apps/docs/src/lib/device.mjs",
      STUB_RELATED: "packages/data/src/a.int.test.ts",
      STUB_ALL: "packages/data/src/a.int.test.ts,b.int.test.ts",
    });
    expect(r.status).toBe(0);
    expect(r.out).toMatch(
      /reaches 1 of the 2 integration tests through what it changes \(apps\/web\/app\/lib\/shared\.ts\):/,
    );
  });
});
