// The tooling tests' Vitest projects (test-projects.mjs): every test under
// scripts/ sits in exactly one tooling project. And the package scripts run each
// set: `pnpm test` leaves out exactly the slow tooling projects, `pnpm
// test:project` is plain Vitest on Caretook's two. Scratch tests sit only in the
// scratch projects, which exist only under VITEST_SCRATCH=1, and git tracks none.
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, matchesGlob, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configDefaults } from "vitest/config";
import { ciEnv } from "../ci/env.mjs";
import { SLOW_TOOLING } from "../ci/tooling-diff.mjs";
import { TOOLING_PROJECTS, misplaced } from "./test-projects.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** @returns {Map<string, string[]>} each listed test file's tooling projects */
const listed = () => {
  const projects = TOOLING_PROJECTS.flatMap((p) => ["--project", p]);
  const out = execFileSync("pnpm", ["exec", "vitest", "list", "--filesOnly", "--json", ...projects], {
    cwd: ROOT,
    // Which project holds a test, whatever this CI run leaves out (scripts/ci/tooling-diff.mjs).
    env: { ...process.env, CARETOOK_CI_SKIP_TOOLING: "" },
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  /** @type {{ file: string, projectName: string }[]} */
  const rows = JSON.parse(out.slice(out.indexOf("[")));
  /** @type {Map<string, string[]>} */
  const byFile = new Map();
  for (const { file, projectName } of rows) {
    const path = relative(ROOT, file);
    byFile.set(path, [...(byFile.get(path) ?? []), projectName]);
  }
  return byFile;
};

describe("misplaced", () => {
  it("passes each test in one tooling project", () => {
    const byFile = new Map([
      ["scripts/loops/a.test.mjs", ["project:tooling"]],
      ["scripts/deploy/c.test.mjs", ["project:unit"]],
    ]);
    expect(misplaced([...byFile.keys()], byFile)).toEqual([]);
  });

  it("names a test in another project, in two, in none, or listed but untracked", () => {
    const byFile = new Map([
      ["scripts/loops/a.test.mjs", ["web:unit"]],
      ["scripts/loops/b.test.mjs", ["project:unit", "project:tooling"]],
      ["scripts/x.test.mjs", ["project:unit"]],
    ]);
    expect(
      misplaced(["scripts/loops/a.test.mjs", "scripts/loops/b.test.mjs", "scripts/d.test.mjs"], byFile),
    ).toEqual([
      "scripts/loops/a.test.mjs: web:unit",
      "scripts/loops/b.test.mjs: project:unit, project:tooling",
      "scripts/d.test.mjs: in no tooling project",
      "scripts/x.test.mjs: listed, but not a tracked test",
    ]);
  });
});

describe("the real tooling projects", () => {
  it("hold every test under scripts/ once, in a run that leaves slow ones out too", () => {
    vi.stubEnv("CARETOOK_CI_SKIP_TOOLING", SLOW_TOOLING.map((t) => t.file).join(","));
    const tracked = execFileSync("git", ["ls-files", "scripts/*.test.mjs"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter((f) => f && !f.startsWith("scripts/browser-checks/"));
    expect(misplaced(tracked, listed())).toEqual([]);
  }, 60_000);

  it("are run by the package scripts", () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(scripts["test:project"]).toBe("vitest run --project project:unit --project project:tooling");
  });
});

// The scanner's full set is run by hand alone (docs/domain/scan.md): a landing that ran it held every other up.
describe("the scanner's full set", () => {
  it("is in scan:sweep and no other project, and no CI run, check or `pnpm test` runs it", async () => {
    const files = execFileSync("git", ["ls-files", "*.sweep.test.ts"], { cwd: ROOT, encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
    expect(files.length).toBeGreaterThan(0);
    const projects = await projectsWith(undefined);
    for (const path of files)
      expect(
        projects.filter((p) => collects(p, path)).map((p) => p.test.name),
        path,
      ).toEqual(["scan:sweep"]);
    // Each `--project` list a runner gives Vitest, and the projects it selects.
    const lists = [
      JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).scripts.test,
      ...["scripts/project/check-body.sh", ".github/workflows/ci.yml"].flatMap((file) =>
        readFileSync(join(ROOT, file), "utf8")
          .replace(/^\s*#.*$/gm, "")
          .replace(/\n\s+--project/g, " --project")
          .split("\n"),
      ),
    ]
      .map((line) => [...line.matchAll(/--project '?(!?[a-z][\w:]*)/g)].map((m) => String(m[1])))
      .filter((flags) => flags.length > 0);
    expect(lists.length).toBeGreaterThan(5);
    for (const flags of lists) {
      const [out, only] = [flags.filter((p) => p.startsWith("!")), flags.filter((p) => !p.startsWith("!"))];
      const runs = only.length ? only.includes("scan:sweep") : !out.includes("!scan:sweep");
      expect(runs, flags.join(" ")).toBe(false);
    }
  });
});

/** @typedef {{ test: { name: string, root?: string, include?: string[], exclude?: string[] } }} Project */

/**
 * The config's projects, loaded afresh with VITEST_SCRATCH as given.
 * @param {string | undefined} value
 * @returns {Promise<Project[]>}
 */
const projectsWith = async (value) => {
  vi.resetModules();
  vi.stubEnv("VITEST_SCRATCH", value);
  const { default: config } = await import("../../vitest.config.ts");
  return /** @type {any} */ (config).test.projects;
};

/**
 * Whether a project's globs collect a repo-relative path, as Vitest matches them.
 * @param {Project} project
 * @param {string} path
 */
const collects = ({ test }, path) => {
  const rel = relative(resolve(ROOT, test.root ?? "."), resolve(ROOT, path));
  if (rel.startsWith("..")) return false;
  const exclude = test.exclude ?? configDefaults.exclude;
  return (test.include ?? []).some((g) => matchesGlob(rel, g)) && !exclude.some((g) => matchesGlob(rel, g));
};

// A scratch name under each folder a test project reads, Node's and the browser's.
const NODE_DIRS = [
  "packages/data/src/db",
  "packages/data/scripts",
  "apps/web/app/lib/todos",
  "apps/web/test",
  "packages/notifications/src",
  "packages/auth/src",
  "packages/api/src/rpc",
];
const INT_DIRS = ["packages/data/src/db", "packages/api/src/rpc", "packages/auth/src"];
const BROWSER_DIRS = ["apps/web/app/routes/app", "apps/web/test"];
const SCRATCH = [
  ...NODE_DIRS.map((dir) => ({ path: `${dir}/probe.scratch.test.ts`, project: "scratch" })),
  ...INT_DIRS.map((dir) => ({ path: `${dir}/probe.scratch.int.test.ts`, project: "scratch:int" })),
  ...BROWSER_DIRS.map((dir) => ({
    path: `${dir}/probe.scratch.browser.test.tsx`,
    project: "scratch:browser",
  })),
];
/** @param {string} path the same file without `.scratch` */
const plain = (path) => path.replace(".scratch.", ".");

describe("scratch tests", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("without VITEST_SCRATCH: no scratch project, and no project collects a scratch name", async () => {
    const projects = await projectsWith(undefined);
    expect(projects.map((p) => p.test.name).filter((n) => n.startsWith("scratch"))).toEqual([]);
    for (const { path } of SCRATCH) {
      // The same name without `.scratch` is collected, so the globs are read right.
      expect(
        projects.some((p) => collects(p, plain(path))),
        plain(path),
      ).toBe(true);
      expect(
        projects.filter((p) => collects(p, path)).map((p) => p.test.name),
        path,
      ).toEqual([]);
    }
  });

  it("under VITEST_SCRATCH=1: each scratch name in its scratch project alone", async () => {
    const projects = await projectsWith("1");
    for (const { path, project } of SCRATCH)
      expect(
        projects.filter((p) => collects(p, path)).map((p) => p.test.name),
        path,
      ).toEqual([project]);
  });

  it("nothing that runs the tests turns VITEST_SCRATCH on", () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(Object.values(scripts).filter((cmd) => String(cmd).includes("VITEST_SCRATCH"))).toEqual([]);
    const workflows = join(ROOT, ".github/workflows");
    const runners = [
      "scripts/project/check-body.sh",
      ...readdirSync(workflows).map((f) => relative(ROOT, join(workflows, f))),
    ];
    for (const file of runners)
      expect(readFileSync(join(ROOT, file), "utf8"), file).not.toContain("VITEST_SCRATCH");
    expect(ciEnv().VITEST_SCRATCH).toBe("0");
  });

  it("git tracks no scratch file", () => {
    const tracked = execFileSync(
      "git",
      ["ls-files", "*.scratch.test.ts", "*.scratch.int.test.ts", "*.scratch.browser.test.tsx"],
      {
        cwd: ROOT,
        encoding: "utf8",
      },
    );
    expect(tracked).toBe("");
  });
});

describe("what makes `vitest --changed` run every test (B-2033)", () => {
  it("the root's or a workspace package's package.json, or a Vite config; not a package outside the workspace", async () => {
    vi.resetModules();
    const { default: config } = await import("../../vitest.config.ts");
    /** @type {string[]} */
    const triggers = /** @type {any} */ (config).test.forceRerunTriggers;
    // Each glob from the repo's root, as Node's matchesGlob takes no dot folder (.loops/) under `**`.
    const fromRoot = triggers.map((g) => (g.startsWith(ROOT) ? g.slice(ROOT.length) : g));
    const fires = (/** @type {string} */ path) => fromRoot.some((g) => matchesGlob(path, g));
    const workspace = [
      ...readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8").matchAll(/^\s+-\s+"([^"]+)"$/gm),
    ].map((m) => String(m[1]));
    const left = workspace.filter((glob) => glob.startsWith("!")).map((glob) => glob.slice(1));
    const manifests = globSync(
      workspace.filter((glob) => !glob.startsWith("!")).map((glob) => `${glob}/package.json`),
      { cwd: ROOT },
    ).filter((path) => !left.includes(dirname(path)));
    expect(manifests).toContain("apps/web/package.json");
    for (const path of manifests) expect(fires(path), path).toBe(true);
    expect(fires("packages/any/package.json")).toBe(true);
    expect(fires("package.json")).toBe(true);
    expect(fires("apps/web/vite.config.ts")).toBe(true);
    expect(fires("tools/deploy/package.json")).toBe(false);
    expect(fires("apps/docs/package.json")).toBe(false);
  });
});
