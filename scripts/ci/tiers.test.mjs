// Caretook's tier reader (tiers.mjs, the workflow's plan job): its fixed path is
// the one risa.json names, it uses Node's own modules alone, its CLI prints the
// plan job's lines, and it answers as the core's reader does on the same data.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, it } from "vitest";

import * as tiers from "./tiers.mjs";
import { proposedTier } from "../project/proposed-tier.mjs";
import { parseYaml } from "../../packages/data/src/db/roles/syncConfig.ts";
import { tierData } from "risa/ci/tier-data.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("./tiers.mjs", import.meta.url));

describe("tiers.mjs", () => {
  // It reads its data at a fixed path (no config loader on the bare runner), so
  // this keeps that path equal to risa.json's paths.tierData.
  it("reads the file the project config names", () => {
    const config = JSON.parse(readFileSync(join(ROOT, "risa.json"), "utf8"));
    expect(tiers.TIER_DATA).toBe(config.paths.tierData);
    expect(fileURLToPath(new URL("./tiers.json", import.meta.url))).toBe(join(ROOT, tiers.TIER_DATA));
  });

  it("imports Node's own modules alone", () => {
    const source = readFileSync(CLI, "utf8");
    const imports = [...source.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.every((m) => m?.startsWith("node:"))).toBe(true);
    expect(source).not.toMatch(/\bimport\(|\brequire\(/);
  });

  const tmp = mkdtempSync(join(tmpdir(), "tiers-cli-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const plan = (/** @type {string} */ ref) =>
    execFileSync("node", [CLI, ref], { cwd: tmp, encoding: "utf8" });

  it("prints the plan job's lines for each tier", () => {
    const want = {
      static: [true, false, false, false, false, false, false, false, false, false],
      unit: [true, true, false, false, false, false, false, false, true, false],
      integration: [true, true, true, false, false, false, false, false, true, true],
      components: [true, true, true, true, false, false, false, true, true, true],
      full: [true, true, true, true, true, false, false, true, true, true],
      candidate: [true, true, true, true, true, true, false, true, true, true],
      release: [true, true, true, true, true, true, true, true, true, true],
    };
    const keys = [...tiers.TIERS, "components2", "unit2", "integration2"];
    for (const [tier, on] of Object.entries(want))
      expect(plan(`ci/${tier}/slice-x-1`)).toBe(
        [`tier=${tier}`, ...keys.map((k, i) => `${k}=${on[i]}`), "narrowed=false", ""].join("\n"),
      );
    const r = spawnSync("node", [CLI, "dev"], { cwd: tmp, encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stderr).toBe("not a ci/<tier>/<name> ref: dev\n");
  });

  it("starts only a narrowed commit's jobs", () => {
    const files = ["a.int.test.ts", "b.browser.test.tsx", "scripts/browser-checks/x.spec.mjs"];
    writeFileSync(join(tmp, ".ci-narrowed.json"), JSON.stringify({ files }));
    expect(plan("ci/full/x")).toBe(
      [
        "tier=full",
        "static=false",
        "unit=false",
        "integration=true",
        "components=true",
        "full=false",
        "candidate=false",
        "release=false",
        "components2=false",
        "unit2=false",
        "integration2=false",
        "narrowed=true",
        "",
      ].join("\n"),
    );
    writeFileSync(join(tmp, ".ci-narrowed.json"), JSON.stringify({ files: ["a.test.ts"] }));
    expect(plan("ci/release/x")).toMatch(/^tier=release\nstatic=false\nunit=true\nintegration=false\n/);
    rmSync(join(tmp, ".ci-narrowed.json"));
  });
});

describe("the plan job's outputs", () => {
  const { planOutputs } = tiers;

  it("refuse a narrowed run of a file only run by hand, alone or beside another", () => {
    const sweep = "apps/web/app/lib/x.sweep.test.ts";
    for (const files of [[sweep], ["a.test.ts", sweep]])
      expect(() => planOutputs("ci/unit/x", files)).toThrow(`no CI job runs ${sweep}`);
  });

  it("give the plan job no integration on a unit run", () => {
    expect(planOutputs("ci/unit/x")).toEqual([
      "tier=unit",
      "static=true",
      "unit=true",
      "integration=false",
      "components=false",
      "full=false",
      "candidate=false",
      "release=false",
      "components2=false",
      "unit2=true",
      "integration2=false",
      "narrowed=false",
    ]);
    expect(planOutputs("ci/components/x")).toContain("components=true");
    expect(planOutputs("ci/components/x")).toContain("full=false");
    expect(planOutputs("ci/full/x")).toContain("full=true");
    expect(() => planOutputs("dev")).toThrow(/not a ci/);
  });

  it("start the browser job only on a candidate run, and the release jobs only on a release run", () => {
    expect(planOutputs("ci/full/x")).toContain("candidate=false");
    expect(planOutputs("ci/candidate/x")).toContain("candidate=true");
    expect(planOutputs("ci/candidate/x", ["scripts/ci/tiers.test.mjs"])).toContain("candidate=false");
    expect(planOutputs("ci/candidate/x")).toContain("release=false");
    expect(planOutputs("ci/release/x")).toContain("release=true");
    expect(planOutputs("ci/release/x", ["scripts/ci/tiers.test.mjs"])).toContain("release=false");
  });

  it("plan all nine component shards on a components run, and only the first on a narrowed one", () => {
    const shards = [
      "components-1",
      "components-2",
      "components-3",
      "components-4",
      "components-5",
      "components-6",
      "components-7",
      "components-8",
      "components-9",
    ];
    expect(tiers.TIER_JOBS.components).toEqual(shards);
    expect(tiers.jobsFor("components").jobs).toEqual(expect.arrayContaining(shards));
    // The first shard has its own switch; the other eight share components2.
    expect(planOutputs("ci/components/x")).toEqual(
      expect.arrayContaining(["components=true", "components2=true"]),
    );
    expect(tiers.narrowedJobs(["apps/web/app/x.browser.test.tsx"])).toEqual(["components-1"]);
    expect(planOutputs("ci/components/x", ["apps/web/app/x.browser.test.tsx"])).toEqual(
      expect.arrayContaining(["components=true", "components2=false"]),
    );
  });

  it("run the build job on every whole run, and on no narrowed one", () => {
    const { jobs } = parseYaml(readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"));
    const output = /outputs\.(\w+) == 'true'/.exec(jobs.build.if)?.[1];
    const file = { unit: "a.test.ts", integration: "a.int.test.ts", components: "a.browser.test.tsx" };
    const narrowed = [...Object.values(file).map((f) => [f]), Object.values(file)];
    for (const tier of tiers.TIERS) {
      expect(tiers.jobsFor(tier).jobs.includes("build"), tier).toBe(true);
      expect(planOutputs(`ci/${tier}/x`), tier).toContain(`${output}=true`);
      for (const files of narrowed)
        expect(planOutputs(`ci/${tier}/x`, files), `${tier} ${files}`).toContain(`${output}=false`);
    }
    for (const files of narrowed) expect(tiers.narrowedJobs(files), `${files}`).not.toContain("build");
  });

  // A landing leaves risa.json's staticCheck to the run of staticTier (B-4713), so
  // that tier's jobs must run every part of it, whichever job a part is moved to.
  it("run all of the landing's static check at the static tier", () => {
    const { jobs } = parseYaml(readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"));
    const { staticCheck } = JSON.parse(readFileSync(join(ROOT, "risa.json"), "utf8")).commands;
    const { STATIC_TIER } = tierData();
    expect(STATIC_TIER).toBe("static");
    // Only what a passing run of that tier really runs: the plan turns the job on, and every part of the
    // step's condition holds there.
    const on = planOutputs(`ci/${STATIC_TIER}/x`);
    const holds = (/** @type {string | undefined} */ condition) =>
      (condition ?? "success()")
        .replace(/^\$\{\{|\}\}$/g, "")
        .split("&&")
        .map((part) => part.trim())
        .every((part) => {
          const output = /^needs\.plan\.outputs\.(\w+) == 'true'$/.exec(part)?.[1];
          return output
            ? on.includes(`${output}=true`)
            : /^(success\(\)|always\(\)|!cancelled\(\))$/.test(part);
        });
    const runs = tiers
      .jobsFor(STATIC_TIER)
      .jobs.filter((name) => holds(jobs[name].if))
      .flatMap((name) => jobs[name].steps)
      .filter((/** @type {{ if?: string }} */ s) => holds(s.if))
      .map((/** @type {{ run?: string }} */ s) => s.run);
    // A check cut in halves (the lint, by what each leaves out: workflows.test.mjs holds the two to the whole)
    // must run every half.
    const every = Object.values(jobs).flatMap((job) =>
      job.steps.map((/** @type {{ run?: string }} */ s) => s.run),
    );
    for (const check of staticCheck.split(" && ")) {
      const parts = every.filter((run) => run === check || run?.startsWith(`${check} --ignore-pattern `));
      expect(parts.length, check).toBeGreaterThan(0);
      expect(runs, check).toEqual(expect.arrayContaining(parts));
    }
  });

  // The plan, the workflow's jobs and the verdict's needs name the same shards, each
  // with its place in the same count, so a shard left out anywhere fails here.
  it.each([
    ["unit", "unit2"],
    ["integration", "integration2"],
    ["components", "components2"],
  ])("every %s shard is in the workflow, at its place, and in the verdict's needs", (tier, rest) => {
    const { jobs } = parseYaml(readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"));
    const shards = tiers.TIER_JOBS[tier];
    const isShard = (/** @type {string} */ name) => new RegExp(`^${tier}-\\d+$`).test(name);
    expect(Object.keys(jobs).filter(isShard)).toEqual(shards);
    expect(jobs.verdict.needs.filter(isShard)).toEqual(shards);
    shards.forEach((name, i) => {
      const of = `${i + 1} of ${shards.length}`;
      expect(name).toBe(`${tier}-${i + 1}`);
      expect(jobs[name].if).toContain(`needs.plan.outputs.${i ? rest : tier} == 'true'`);
      const step = jobs[name].steps.find((/** @type {{ id: string }} */ s) => s.id === "test");
      if (tier !== "unit") expect(step.name).toContain(`(shard ${of})`);
      expect(step.run).toMatch(new RegExp(`--shard=${i + 1}/${shards.length}\\s`));
      if (tier !== "integration") expect(step.run).toContain("--time-gate ");
      expect(step.run).toContain(`--outputFile.json=ci-results/${name}.json`);
      expect(jobs[name].steps.find((/** @type {{ id: string }} */ s) => s.id === "report").run).toContain(
        `ci-results/${name}.json`,
      );
    });
  });

  it("start only a narrowed run's files' jobs, the components in one", () => {
    expect(planOutputs("ci/full/x", ["a.int.test.ts"])).toEqual([
      "tier=full",
      "static=false",
      "unit=false",
      "integration=true",
      "components=false",
      "full=false",
      "candidate=false",
      "release=false",
      "components2=false",
      "unit2=false",
      "integration2=false",
      "narrowed=true",
    ]);
  });
});

// The tier a landing proposes, by the core's check plan on this repo's rules
// (scripts/project/check-plan-rules.json).
describe("the proposed tier", () => {
  // .gitattributes holds the registries' union merge, which the registry-merge
  // tooling test covers: the check's tooling step, not the suite.
  it("is the tooling tier for .gitattributes, and still a code file's tier beside it", () => {
    expect(proposedTier([".gitattributes"])).toBe("none");
    expect(proposedTier([".gitattributes", "scripts/project/check-plan-rules.json"])).toBe("none");
    expect(proposedTier([".gitattributes", "apps/web/app/x.ts"])).toBe("components");
    expect(proposedTier([".gitattributes", "packages/data/src/x.ts"])).toBe("integration");
  });

  // Only ci.yml, the image it runs in and its actions shape a CI run (B-2058).
  it("is the full tier for the CI workflow, its image and its actions, unit for any other workflow", () => {
    expect(proposedTier([".github/workflows/ci.yml"])).toBe("full");
    expect(proposedTier([".github/workflows/chromium-image.yml"])).toBe("full");
    expect(proposedTier([".github/actions/setup/action.yml"])).toBe("full");
    expect(proposedTier([".github/workflows/deploy.yml"])).toBe("unit");
    expect(
      proposedTier([".github/workflows/deploy.yml", "scripts/deploy/workflows.test.mjs", "ops/runbook.md"]),
    ).toBe("unit");
  });
});

// The core reads the same file through its own reader: the two must agree on
// every symbol the core takes from tiers.mjs.
describe("the two tier readers", () => {
  const core = tierData();
  // A file for each group's pattern, and some more.
  const DATA = JSON.parse(readFileSync(new URL("./tiers.json", import.meta.url), "utf8"));
  const files = [
    ...DATA.fileGroups.map((/** @type {{ pattern: string }} */ g) => g.pattern.replace("*", "x/y")),
    "a.test.ts",
    "apps/web/app/x.test.ts",
    "packages/data/src/x.int.test.ts",
    "apps/web/app/routes/x.browser.test.tsx",
    "scripts/browser-checks/sign-in.spec.mjs",
    "scripts/browser-checks/fixtures.mjs",
    "scripts/browser-checks.spec.mjs",
    "README.md",
  ];

  it("agree on the tiers, their jobs and the marker files", () => {
    expect(core.TIERS).toEqual(tiers.TIERS);
    expect(core.TIER_JOBS).toEqual(tiers.TIER_JOBS);
    expect(core.NARROWED_FILE).toBe(tiers.NARROWED_FILE);
    expect(core.FORCED_FLAKE_FILE).toBe(tiers.FORCED_FLAKE_FILE);
    for (const t of [...tiers.TIERS, "none", "ci", ""]) {
      expect(core.isTier(t)).toBe(tiers.isTier(t));
      if (tiers.isTier(t)) expect(core.jobsFor(t)).toEqual(tiers.jobsFor(t));
      else
        expect(() => core.jobsFor(t)).toThrow(
          /** @type {Error} */ (catching(() => tiers.jobsFor(t))).message,
        );
    }
  });

  it("agree on each file's group and tier, and a browser check's spec", () => {
    for (const f of files) {
      expect(core.fileGroup(f), f).toBe(tiers.fileGroup(f));
      expect(core.fileTier(f), f).toBe(tiers.fileTier(f));
      expect(core.isBrowserCheckFile(f), f).toBe(tiers.isBrowserCheckFile(f));
    }
    for (const check of ["sign-in", "roundtrip"])
      expect(core.browserCheckFile(check)).toBe(tiers.browserCheckFile(check));
    for (let i = 0; i < files.length; i++)
      expect(core.narrowedJobs(files.slice(i))).toEqual(tiers.narrowedJobs(files.slice(i)));
    expect(core.narrowedJobs([])).toEqual(tiers.narrowedJobs([]));
  });

  it("agree on CI refs", () => {
    for (const t of tiers.TIERS)
      for (const branch of ["dev", "refs/heads/slice/t/2", "prd/x"])
        expect(core.ciRefName(t, branch)).toBe(tiers.ciRefName(t, branch));
    expect(() => core.ciRefName("dev", "x")).toThrow(/unknown tier/);
    expect(() => tiers.ciRefName("dev", "x")).toThrow(/unknown tier/);
    for (const ref of [
      "ci/unit/x",
      "refs/heads/ci/release/a/b",
      "ci/nope/x",
      "ci/unit/",
      "dev",
      "xci/unit/x",
    ])
      expect(core.parseCiRef(ref), ref).toEqual(tiers.parseCiRef(ref));
  });
});

/** The error a call throws. @param {() => unknown} f */
function catching(f) {
  try {
    f();
  } catch (e) {
    return e;
  }
  throw new Error("it didn't throw");
}
