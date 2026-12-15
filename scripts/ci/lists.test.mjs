// The brake list and the quarantine, and the real Vitest setup that skips what
// the quarantine names: by default, and the other way round under
// CARETOOK_QUARANTINE=run. A file in RISA_QUARANTINE_RUN, or named by a local run's
// file filters, runs its listed tests.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import {
  globToRegExp,
  isBrake,
  isQuarantined,
  parseBrakeList,
  parseQuarantine,
  namesTest,
  quarantineRunFiles,
  readLists,
  skipsTest,
  staleEntries,
} from "./lists.mjs";
import { cliFilters, filteredRunFiles } from "./quarantine-filters.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

describe("the brake list", () => {
  it("reads globs, skipping comments and blanks", () => {
    expect(parseBrakeList("# a\n\n a/*.ts \nb/**\n")).toEqual(["a/*.ts", "b/**"]);
  });

  it("keeps * inside a directory and lets ** cross them", () => {
    expect(globToRegExp("a/*.ts").test("a/b.ts")).toBe(true);
    expect(globToRegExp("a/*.ts").test("a/b/c.ts")).toBe(false);
    expect(globToRegExp("a/**/*.ts").test("a/c.ts")).toBe(true);
    expect(globToRegExp("a/**/*.ts").test("a/b/c.ts")).toBe(true);
    expect(globToRegExp("a/**").test("a/b/c.ts")).toBe(true);
    expect(isBrake("a.bts", ["a.ts"])).toBe(false);
  });

  it("reads a check: line as that browser check's spec", () => {
    expect(parseBrakeList("check:first-sync\n")).toEqual(["scripts/browser-checks/first-sync.spec.mjs"]);
  });

  it.each(["first-sync", "roundtrip", "layout-offline", "session-end", "live-notes"])(
    "brakes on the %s browser check, and not on a check outside the sync flows",
    async (check) => {
      const { brakes } = await readLists(root);
      expect(isBrake(`scripts/browser-checks/${check}.spec.mjs`, brakes)).toBe(true);
      expect(isBrake("scripts/browser-checks/marketing.spec.mjs", brakes)).toBe(false);
    },
  );

  it.each([
    "apps/web/app/lib/sync/uploader.browser.test.tsx",
    "apps/web/app/lib/todos/todos.sync.browser.test.tsx",
    "apps/web/app/lib/timeline/timeline.sync.test.ts",
    "packages/api/src/syncTodos.int.test.ts",
    "packages/data/src/permissions/permissions.test.ts",
    "packages/data/src/db/roles/roles.int.test.ts",
    "packages/api/src/connectors/readTools.int.test.ts",
    "packages/data/src/db/seeds/guard.int.test.ts",
  ])("covers %s", async (file) => {
    expect(isBrake(file, (await readLists(root)).brakes)).toBe(true);
  });
});

describe("the quarantine", () => {
  const entry = { file: "a/b.test.ts", name: "suite breaks", item: "B-1" };

  it("holds no test on the brake list", async () => {
    const { brakes, quarantine } = await readLists(root);
    expect(quarantine.filter((e) => isBrake(e.file, brakes))).toEqual([]);
  });

  it("reads tab-separated lines and refuses a broken one", () => {
    expect(parseQuarantine("# header\n\na/b.test.ts\tsuite breaks\tB-1\n")).toEqual([entry]);
    expect(() => parseQuarantine("a/b.test.ts\tno item")).toThrow(/needs/);
    expect(() => parseQuarantine("a/b.test.ts\tname\tnot-an-item")).toThrow(/needs/);
  });

  it("matches a test by file and full name, from a relative or absolute path", () => {
    expect(isQuarantined([entry], "a/b.test.ts", "suite breaks")).toBe(true);
    expect(isQuarantined([entry], "/repo/a/b.test.ts", "suite breaks")).toBe(true);
    expect(isQuarantined([entry], "/repo/xa/b.test.ts", "suite breaks")).toBe(false);
    expect(isQuarantined([entry], "a/b.test.ts", "suite other")).toBe(false);
  });

  it("skips a listed test by default, and all but listed ones when asked to run them", () => {
    expect(skipsTest([entry], entry.file, entry.name, "")).toBe(true);
    expect(skipsTest([entry], entry.file, "another", "")).toBe(false);
    expect(skipsTest([entry], entry.file, entry.name, "run")).toBe(false);
    expect(skipsTest([entry], entry.file, "another", "run")).toBe(true);
  });

  it("runs a named file's listed tests, and leaves other files' skipped", () => {
    const other = { ...entry, file: "a/c.test.ts" };
    const skips = (/** @type {string} */ file, /** @type {string} */ name = entry.name) =>
      skipsTest([entry, other], file, name, "", [entry.file]);
    expect(skips(entry.file)).toBe(false);
    expect(skips(`/repo/${entry.file}`)).toBe(false);
    expect(skips(entry.file, "another")).toBe(false);
    expect(skips(other.file)).toBe(true);
    expect(skips(`/repo/${other.file}`)).toBe(true);
    // A name is the whole repo-relative path, not the end of one.
    expect(skipsTest([entry], entry.file, entry.name, "", ["b.test.ts"])).toBe(true);
  });

  it("ignores the named files under CARETOOK_QUARANTINE=run", () => {
    expect(skipsTest([entry], entry.file, entry.name, "run", [entry.file])).toBe(false);
    expect(skipsTest([entry], entry.file, "another", "run", [entry.file])).toBe(true);
  });

  it("reads RISA_QUARANTINE_RUN's files: none when empty or unset", () => {
    expect(quarantineRunFiles({ RISA_QUARANTINE_RUN: "a/b.test.ts  a/c.test.ts " })).toEqual([
      "a/b.test.ts",
      "a/c.test.ts",
    ]);
    expect(quarantineRunFiles({ RISA_QUARANTINE_RUN: "a/b.test.ts", CI: "" })).toEqual(["a/b.test.ts"]);
    expect(quarantineRunFiles({ RISA_QUARANTINE_RUN: " " })).toEqual([]);
    expect(quarantineRunFiles({})).toEqual([]);
  });

  it("ignores RISA_QUARANTINE_RUN and the filtered files in CI", () => {
    expect(quarantineRunFiles({ RISA_QUARANTINE_RUN: "a/b.test.ts", CI: "true" }, ["a/c.test.ts"])).toEqual(
      [],
    );
    expect(
      quarantineRunFiles({ RISA_QUARANTINE_RUN: "a/b.test.ts" }, ["a/c.test.ts", "a/b.test.ts"]),
    ).toEqual(["a/b.test.ts", "a/c.test.ts"]);
  });
});

describe("the command line's file filters", () => {
  const vitest = (/** @type {string[]} */ ...args) => [
    "/usr/bin/node",
    "/r/node_modules/vitest/vitest.mjs",
    ...args,
  ];

  it("are a Vitest run's positional filters, not option values, without a line suffix", () => {
    expect(
      cliFilters(vitest("run", "--project", "web:unit", "a/b.test.ts:12", "--reporter=json", "-t", "name")),
    ).toEqual(["a/b.test.ts"]);
    expect(cliFilters(vitest("run", "--project", "web:unit"))).toEqual([]);
    expect(cliFilters(vitest("list", "--filesOnly"))).toEqual([]);
    // A worker or a script importing the config: not a command line to read.
    expect(
      cliFilters(["/usr/bin/node", "/r/node_modules/vitest/dist/workers/forks.js", "a/b.test.ts"]),
    ).toEqual([]);
  });

  it("select the quarantined files Vitest would run: substrings, from the cwd, absolute, any case", () => {
    const entries = [
      { file: "apps/web/app/x.browser.test.tsx" },
      { file: "scripts/ci/y.test.mjs" },
      { file: "scripts/ci/y.test.mjs" },
    ];
    const run = (/** @type {string[]} */ filters, cwd = "/r") =>
      filteredRunFiles(entries, filters, "/r", cwd);
    expect(run([])).toEqual([]);
    expect(run(["x.browser"])).toEqual(["apps/web/app/x.browser.test.tsx"]);
    expect(run(["./scripts/ci/Y.test.mjs"])).toEqual(["scripts/ci/y.test.mjs"]);
    expect(run(["app/x.browser.test.tsx"], "/r/apps/web")).toEqual(["apps/web/app/x.browser.test.tsx"]);
    expect(run(["/r/scripts/ci/y.test.mjs"])).toEqual(["scripts/ci/y.test.mjs"]);
    expect(run(["scripts/"])).toEqual(["scripts/ci/y.test.mjs"]);
    expect(run(["z.test.mjs", "/elsewhere/y.test.mjs"])).toEqual([]);
  });
});

describe("stale entries", () => {
  const source = `describe("suite", () => {
  it("breaks", () => {});
  it.each([["a", 1]])("counts %s to $n", () => {});
  test(\`waits \${"long"}\`, () => {});
});
describe.each(["a"] as const)("table %s", () => {
  it("holds", () => {});
});
`;
  const files = ["a/b.test.ts"];
  const read = () => source;
  const q = (/** @type {string} */ file, /** @type {string} */ name) => ({ file, name, item: "B-1" });

  it("finds a name built from the file's titles, placeholders matching any text", () => {
    expect(namesTest("suite breaks", source)).toBe(true);
    expect(namesTest("suite counts a to 1", source)).toBe(true);
    expect(namesTest("suite waits a while", source)).toBe(true);
    expect(namesTest("table b holds", source)).toBe(true);
    expect(namesTest("suite mends", source)).toBe(false);
    expect(namesTest("suite", "no tests here")).toBe(false);
  });

  it("finds a name under a table named by a variable, and needs one title with words of its own", () => {
    const named = `describe.each(WAYS)("$way", () => {
  test("asks", () => {});
});
`;
    expect(namesTest("Back asks", named)).toBe(true);
    expect(namesTest("Back leaves", named)).toBe(false);
  });

  it("flags a missing file, a missing title and an unmatched brake, and not a good entry", () => {
    const lists = {
      brakes: ["a/*.test.ts", "c/**"],
      quarantine: [
        q("a/b.test.ts", "suite breaks"),
        q("a/gone.test.ts", "suite breaks"),
        q("a/b.test.ts", "suite renamed"),
      ],
    };
    expect(staleEntries(lists, files, read)).toEqual([
      "brake: c/**",
      "quarantine: a/gone.test.ts\tsuite breaks\tB-1 (no such file)",
      "quarantine: a/b.test.ts\tsuite renamed\tB-1",
    ]);
  });

  it("has none in the repo's lists: each brake matches a test file, each quarantined test exists", async () => {
    const tests = execFileSync(
      "git",
      ["ls-files", "*.test.ts", "*.test.tsx", "*.test.mjs", "scripts/browser-checks/*.spec.mjs"],
      { cwd: root, encoding: "utf8", maxBuffer: 10_000_000 },
    )
      .split("\n")
      .filter(Boolean);
    const stale = staleEntries(await readLists(root), tests, (file) =>
      readFileSync(join(root, file), "utf8"),
    );
    expect(stale).toEqual([]);
  });
});

describe("the quarantineCheck hook", () => {
  const script = join(root, "scripts/ci/quarantine-check.mjs");
  const dirs = /** @type {string[]} */ ([]);
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  /** A tree with one test file and LIST as its quarantine: the script's exit and lines. */
  const check = (/** @type {string} */ list) => {
    const tree = mkdtempSync(join(tmpdir(), "caretook-quarantine-check-"));
    dirs.push(tree);
    mkdirSync(join(tree, "a"));
    mkdirSync(join(tree, "scripts/ci"), { recursive: true });
    writeFileSync(join(tree, "a/b.test.ts"), `describe("suite", () => { it("breaks", () => {}); });\n`);
    writeFileSync(join(tree, "scripts/ci/brake-list.txt"), "");
    writeFileSync(join(tree, "scripts/ci/quarantine.txt"), `# header\n${list}`);
    const r = spawnSync(process.execPath, [script, tree], { encoding: "utf8" });
    return { code: r.status, lines: r.stdout.split("\n").filter(Boolean) };
  };

  it("passes a tree whose entries name a test, and fails one per bad entry", () => {
    expect(check("a/b.test.ts\tsuite breaks\tB-1\n")).toEqual({ code: 0, lines: [] });
    expect(
      check(
        "a/b.test.ts\tsuite breaks\tB-1\na/gone.test.ts\tsuite breaks\tB-2\na/b.test.ts\tsuite mends\tB-3\n",
      ),
    ).toEqual({
      code: 1,
      lines: [
        "quarantine: a/gone.test.ts\tsuite breaks\tB-2 (no such file)",
        "quarantine: a/b.test.ts\tsuite mends\tB-3",
      ],
    });
    expect(check("a/b.test.ts\tno item\n").code).toBe(1);
  });

  it("is a check that didn't run, never a refusal, with no tree", () => {
    expect(spawnSync(process.execPath, [script, join(tmpdir(), "caretook-no-such-tree")]).status).toBe(2);
  });
});

describe("the Vitest setup", () => {
  const dir = mkdtempSync(join(tmpdir(), "caretook-quarantine-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    join(dir, "fixture.test.mjs"),
    `describe("suite", () => {
  it("listed", () => { throw new Error("a quarantined test ran"); });
  it("listed too", () => { throw new Error("a quarantined test ran"); });
  it("other", () => {});
});
`,
  );
  writeFileSync(
    join(dir, "vitest.config.mjs"),
    `import { quarantineRunFiles } from ${JSON.stringify(join(root, "scripts/ci/lists.mjs"))};
import { cliFilters, filteredRunFiles } from ${JSON.stringify(join(root, "scripts/ci/quarantine-filters.mjs"))};
const entries = [
  { file: "fixture.test.mjs", name: "suite listed", item: "B-1" },
  { file: "fixture.test.mjs", name: "suite listed too", item: "B-1" },
];
export default { test: {
  root: ${JSON.stringify(dir)},
  globals: true,
  include: ["fixture.test.mjs"],
  setupFiles: [${JSON.stringify(join(root, "scripts/ci/quarantine-setup.mjs"))}],
  provide: { caretookQuarantine: { entries, mode: process.env.CARETOOK_QUARANTINE ?? "", runFiles: quarantineRunFiles(process.env, filteredRunFiles(entries, cliFilters(), ${JSON.stringify(dir)})), notify: !process.env.CI } },
} };
`,
  );

  let runs = 0;
  // CI unset and no named files unless `env` says so, wherever this file itself runs.
  const run = (
    /** @type {string} */ mode,
    /** @type {Record<string, string>} */ env = {},
    /** @type {string[]} */ filters = [],
  ) => {
    const out = join(dir, `out-${++runs}.json`);
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        "--config",
        join(dir, "vitest.config.mjs"),
        "--reporter=json",
        `--outputFile=${out}`,
        ...filters,
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, CI: "", RISA_QUARANTINE_RUN: "", CARETOOK_QUARANTINE: mode, ...env },
      },
    );
    const report = JSON.parse(readFileSync(out, "utf8"));
    const statuses = Object.fromEntries(
      report.testResults[0].assertionResults.map((/** @type {any} */ a) => [a.fullName, a.status]),
    );
    // The skip notices: lines naming the list.
    const told = r.stderr.split("\n").filter((line) => line.includes("scripts/ci/quarantine.txt")).length;
    return { code: r.status, statuses, told };
  };

  it("skips a listed test by default, saying so once per file, and silently in CI", () => {
    const { code, statuses, told } = run("");
    expect(code).toBe(0);
    expect(statuses["suite other"]).toBe("passed");
    expect(statuses["suite listed"]).not.toBe("failed");
    expect(told).toBe(1);
    expect(run("", { CI: "true" }).told).toBe(0);
  }, 60_000);

  it("runs a listed test of a file the command line names, but not in CI", () => {
    const local = run("", {}, ["fixture.test"]);
    expect(local.code).not.toBe(0);
    expect(local.statuses["suite listed"]).toBe("failed");
    expect(local.statuses["suite other"]).toBe("passed");
    const ci = run("", { CI: "true" }, ["fixture.test"]);
    expect(ci.code).toBe(0);
    expect(ci.statuses["suite listed"]).not.toBe("failed");
  }, 60_000);

  it("runs only the listed test under CARETOOK_QUARANTINE=run", () => {
    const { code, statuses } = run("run");
    expect(code).not.toBe(0);
    expect(statuses["suite listed"]).toBe("failed");
    expect(statuses["suite other"]).not.toBe("passed");
  }, 60_000);

  it("runs a listed test of a file named in RISA_QUARANTINE_RUN, beside the others", () => {
    const { code, statuses } = run("", { RISA_QUARANTINE_RUN: "x.test.mjs fixture.test.mjs" });
    expect(code).not.toBe(0);
    expect(statuses["suite listed"]).toBe("failed");
    expect(statuses["suite other"]).toBe("passed");
  }, 60_000);

  describe("in the real config", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.resetModules();
    });

    it("is handed RISA_QUARANTINE_RUN's files in every project", async () => {
      vi.stubEnv("CI", "");
      vi.stubEnv("RISA_QUARANTINE_RUN", "a/b.test.ts");
      vi.resetModules();
      const { default: config } = await import("../../vitest.config.ts");
      const { projects } = /** @type {any} */ (config).test;
      expect(projects.length).toBeGreaterThan(0);
      for (const { test } of projects)
        expect(test.provide.caretookQuarantine.runFiles, test.name).toEqual(["a/b.test.ts"]);
    });
  });

  it("is in every project of the real config, so a local check skips them too", () => {
    const text = readFileSync(join(root, "vitest.config.ts"), "utf8");
    expect(text).toMatch(/\]\s*(\.map\(\w+\)\s*)*\.map\(withQuarantine\),/);
    const listed = execFileSync(
      "pnpm",
      ["exec", "vitest", "list", "--filesOnly", "--project", "project:unit"],
      {
        cwd: root,
        encoding: "utf8",
      },
    );
    expect(listed).toContain("ci/lists.test.mjs");
  }, 60_000);
});
