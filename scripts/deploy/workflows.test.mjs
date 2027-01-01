// The deploy Actions, read as YAML: they parse, the deploy
// runs its steps in the agreed order, every secret they name is one the
// deploy env check knows (or a CI-only one), the CLIs come from tools/deploy's
// lockfile, and inputs never reach a shell unquoted. Parsed with
// the sync config's YAML reader (no YAML dependency), which refuses what it
// doesn't know, so the workflows stay plain.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, matchesGlob } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DEPLOY_ENV_VARIABLES } from "../../apps/web/app/.server/deployEnv.ts";
import { parseYaml as parseYamlStrict } from "../../packages/data/src/db/roles/syncConfig.ts";
import { UNIT_PROJECTS } from "../ci/shards.mjs";

/** The reader refuses an inline `{}` (the watch's empty permissions); those lines are checked as text. */
const parseYaml = (text) => parseYamlStrict(text.replace(/^permissions: \{\}$/m, "permissions:"));

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) => readFileSync(`${root}${path}`, "utf8");

const WORKFLOWS = readdirSync(`${root}.github/workflows`)
  .filter((f) => f.endsWith(".yml"))
  .map((f) => `.github/workflows/${f}`);
const ACTIONS = [".github/actions/setup/action.yml"];

/** Every Chromium install's command: the script bounds apt's stalls, then installs (again, unbounded, if that fails). */
const INSTALL_CHROMIUM = "bash scripts/ci/install-chromium.sh";
/** A component job's container: the Chromium image, or none (an empty name) when it can't be pulled. */
const IN_IMAGE = "${{ needs.plan.outputs.chromium_image }}";
/** The install runs only when the job isn't in the image. */
const NO_IMAGE = "${{ needs.plan.outputs.chromium_image == '' }}";

/** Secrets only the Actions hold: never a Vercel or server variable. */
const CI_ONLY_SECRETS = [
  "VERCEL_TOKEN",
  "POWERSYNC_ADMIN_TOKEN",
  "MIGRATIONS_DATABASE_URL",
  "FIRST_ACCOUNT_EMAIL",
];

const secretsIn = (text) => [...new Set([...text.matchAll(/\bsecrets\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))];

/** The comment block at the top of a file, before its first key. */
const header = (text) => text.slice(0, text.search(/^[a-z]/m));

const stepsOf = (workflow) => Object.values(workflow.jobs).flatMap((job) => job.steps ?? []);

describe("the deploy workflows", () => {
  it("are all here", () => {
    expect(WORKFLOWS.sort()).toEqual([
      ".github/workflows/admin-grant.yml",
      ".github/workflows/chromium-image.yml",
      ".github/workflows/ci.yml",
      ".github/workflows/codeql.yml",
      ".github/workflows/db-access.yml",
      ".github/workflows/deploy-environment.yml",
      ".github/workflows/deploy.yml",
      ".github/workflows/first-account.yml",
      ".github/workflows/label-check-build.yml",
      ".github/workflows/remove-passkeys.yml",
      ".github/workflows/reset-staging.yml",
      ".github/workflows/rotate-jwks.yml",
      ".github/workflows/seed-staging.yml",
      ".github/workflows/testflight-archive.yml",
      ".github/workflows/watch.yml",
    ]);
  });

  it.each([...WORKFLOWS, ...ACTIONS])("%s parses", (path) => {
    const doc = parseYaml(read(path));
    expect(doc).toBeTypeOf("object");
    if (path.includes("/workflows/")) {
      expect(doc).toHaveProperty("on");
      expect(Object.keys(doc.jobs).length).toBeGreaterThan(0);
      for (const step of stepsOf(doc)) expect(step.run ?? step.uses).toBeTruthy();
    }
  });

  it("deploys on pushes to staging and main, one at a time per environment", () => {
    const deploy = parseYaml(read(".github/workflows/deploy.yml"));
    // Only those two branches ever deploy: no previews for dev, prd/ or PRs (B-243).
    expect(Object.keys(deploy.on)).toEqual(["push", "workflow_dispatch"]);
    // Any change but one to the help site alone, which has its own deploy.
    expect(deploy.on.push).toEqual({ branches: ["staging", "main"], "paths-ignore": ["apps/docs/**"] });
    const target = "${{ inputs.environment || (github.ref_name == 'main' && 'production' || 'staging') }}";
    expect(deploy.jobs.deploy.with.environment).toBe(target);
    const one = parseYaml(read(".github/workflows/deploy-environment.yml"));
    expect(Object.keys(one.on)).toEqual(["workflow_call"]);
    expect(one.jobs.deploy.concurrency).toEqual({
      group: "deploy-${{ inputs.environment }}",
      "cancel-in-progress": "false",
    });
    expect(one.jobs.deploy.environment).toBe("${{ inputs.environment }}");
    expect(one.jobs.deploy.env.DEPLOY_TARGET).toBe("${{ inputs.environment }}");
  });

  it("deploys the demo after a green production deploy, or by a manual run, from main only (B-3037)", () => {
    const deploy = parseYaml(read(".github/workflows/deploy.yml"));
    // `needs` with no status function in `if`: a failed or cancelled production deploy skips it.
    expect(deploy.jobs.demo).toMatchObject({
      needs: "deploy",
      if: "github.event_name == 'push' && github.ref_name == 'main'",
      uses: deploy.jobs.deploy.uses,
      with: { environment: "demo" },
    });
    expect(deploy.on.workflow_dispatch.inputs.environment.options).toEqual(["demo"]);

    const guard = parseYaml(read(".github/workflows/deploy-environment.yml")).jobs.deploy.steps[0];
    expect(guard.id).toBe("guard");
    expect(guard.if).toBe("inputs.environment == 'demo'");
    const runGuard = (ref) =>
      spawnSync("bash", ["-c", guard.run], { env: { ...process.env, REF_NAME: ref }, encoding: "utf8" });
    expect(runGuard("main").status).toBe(0);
    for (const ref of ["staging", "dev", "prd/demo-site-3"]) expect(runGuard(ref).status).toBe(1);
  });

  // The label check's build also runs on a push to its one branch (scripts/scan-check/labelCheckBuild.test.mjs), and
  // TestFlight's archive on a push to a `testflight/<server>/` one (scripts/build/testflight.test.mjs).
  it.each(
    WORKFLOWS.filter(
      (p) =>
        !/\/(deploy|deploy-environment|ci|codeql|chromium-image|watch|label-check-build|testflight-archive)\.yml$/.test(
          p,
        ),
    ),
  )("%s runs only by hand", (path) => {
    expect(Object.keys(parseYaml(read(path)).on)).toEqual(["workflow_dispatch"]);
  });

  it("builds the Chromium image by hand or on a CI push that changes what goes into it", () => {
    const text = read(".github/workflows/chromium-image.yml");
    const doc = parseYaml(text);
    expect(Object.keys(doc.on).sort()).toEqual(["push", "workflow_dispatch"]);
    expect(doc.on.push.branches).toEqual(["ci/**"]);
    expect(doc.on.push.paths).toEqual(
      expect.arrayContaining([
        "package.json",
        ".nvmrc",
        ".github/chromium-image/**",
        "scripts/ci/chromium-image.mjs",
      ]),
    );
    expect(doc.permissions).toEqual({ contents: "read", packages: "write" });
    expect(secretsIn(text)).toEqual([]);
    const steps = doc.jobs.image.steps;
    // Tagged by the same script CI's plan job asks, and never pushed over.
    expect(steps.find((s) => s.id === "ref").run).toContain("scripts/ci/chromium-image.mjs ref");
    for (const id of ["build", "push"])
      expect(steps.find((s) => s.id === id).if).toBe("${{ steps.exists.outputs.exists != 'true' }}");
  });

  it("runs CI only on a push to a ci/ ref, reading no secret", () => {
    const text = read(".github/workflows/ci.yml");
    const ci = parseYaml(text);
    expect(Object.keys(ci.on)).toEqual(["push"]);
    expect(ci.on.push).toEqual({ branches: ["ci/**"] });
    expect(secretsIn(text)).toEqual([]);
    expect(text).not.toMatch(/\bsecrets\b(?!: none)/);
    expect(ci.permissions).toEqual({ contents: "read" });
    expect(ci.concurrency["cancel-in-progress"]).toBe("true");
  });

  it("checks CI out by the pushed SHA and keeps the job's token out of the checkout", () => {
    const ci = parseYaml(read(".github/workflows/ci.yml"));
    for (const job of Object.values(ci.jobs)) {
      const checkout = job.steps.find((s) => s.id === "checkout");
      expect(checkout.with.ref).toBe("${{ github.sha }}");
      expect(checkout.with["persist-credentials"]).toBe("false");
    }
  });

  it("runs the browser tooling project in CI's integration job, not its unit job", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    for (const name of ["unit-1", "unit-2"]) {
      const unit = jobs[name].steps.find((s) => s.id === "test").run;
      expect(unit).toContain("--project project:tooling");
      expect(unit).not.toContain("tooling:browser");
    }
    // The real project split: a pattern Vitest ignores fails here.
    const projects = ["project:tooling", "tooling:browser"];
    const out = execFileSync(
      "pnpm",
      ["exec", "vitest", "list", "--filesOnly", "--json", ...projects.flatMap((p) => ["--project", p])],
      { cwd: root, encoding: "utf8" },
    );
    /** @type {{ file: string, projectName: string }[]} */
    const listed = JSON.parse(out.slice(out.indexOf("[")));
    const isRunner = ({ file }) => file.endsWith("project/browser-run.test.mjs");
    const [tooling, browser] = projects.map((p) => listed.filter((one) => one.projectName === p));
    expect(tooling.length).toBeGreaterThan(1);
    expect(tooling.some(isRunner)).toBe(false);
    expect(browser.map(isRunner)).toEqual([true]);
    const step = jobs["integration-1"].steps.find((s) => s.id === "browser-tooling");
    expect(step.run).toContain("--project tooling:browser");
    expect(step.if).toBe("${{ !cancelled() }}");
    const report = jobs["integration-1"].steps.find((s) => s.id === "report").run;
    expect(report).toContain("ci-results/browser-tooling.json");
  }, 60_000);

  it("gates CI's jobs on the tier and always writes a verdict unless cancelled", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    const tierOf = {
      static: "static",
      lint: "static",
      "lint-2": "static",
      "unit-1": "unit",
      "unit-2": "unit",
      "integration-1": "integration",
      "integration-2": "integration",
      "integration-3": "integration",
      "integration-4": "integration",
      "components-1": "components",
      "components-2": "components",
      "components-3": "components",
      "components-4": "components",
      "components-5": "components",
      "components-6": "components",
      "components-7": "components",
      "components-8": "components",
      "components-9": "components",
      build: "static",
      browser: "candidate",
      "browser-2": "release",
      "browser-3": "release",
      "zone-browser": "release",
      "zone-components-1": "release",
      "zone-components-2": "release",
    };
    const tierJobs = Object.keys(tierOf);
    expect([...Object.keys(jobs)].sort()).toEqual(["plan", ...tierJobs, "verdict"].sort());
    // A narrowed run has one job of each sharded tier, so the other shards have their own switch.
    const switchOf = {
      ...tierOf,
      "unit-2": "unit2",
      "integration-2": "integration2",
      "integration-3": "integration2",
      "integration-4": "integration2",
      "components-2": "components2",
      "components-3": "components2",
      "components-4": "components2",
      "components-5": "components2",
      "components-6": "components2",
      "components-7": "components2",
      "components-8": "components2",
      "components-9": "components2",
    };
    for (const name of tierJobs)
      expect(jobs[name].if).toBe(`\${{ needs.plan.outputs.${switchOf[name]} == 'true' }}`);
    expect(jobs.verdict.if).toBe("${{ !cancelled() }}");
    expect([...jobs.verdict.needs].sort()).toEqual(["plan", ...tierJobs].sort());
    const upload = jobs.verdict.steps.at(-1);
    expect(upload.uses).toMatch(/^actions\/upload-artifact@[0-9a-f]{40}$/);
    expect(upload.with).toMatchObject({ name: "verdict", "retention-days": "7" });
    for (const n of [1, 2, 3, 4]) {
      const ids = jobs[`integration-${n}`].steps.map((s) => s.id);
      expect(ids.indexOf("postgres")).toBe(ids.indexOf("test") - 1);
      expect(jobs[`integration-${n}`].steps.find((s) => s.id === "postgres").run).toBe(
        "bash scripts/ci/start-postgres.sh",
      );
    }
  });

  it.each([1, 2])("runs CI's unit shard %i, timed on its own, and reports it", (n) => {
    const job = parseYaml(read(".github/workflows/ci.yml")).jobs[`unit-${n}`];
    const run = (id) => job.steps.find((s) => s.id === id).run;
    expect(run("test")).toMatch(/^node scripts\/ci\/test-job\.mjs --time-gate /);
    expect(run("test")).toContain(`--project project:tooling --shard=${n}/2`);
    expect(run("test")).toContain(`--outputFile.json=ci-results/unit-${n}.json`);
    expect(run("report")).toContain(`ci-results/unit-${n}.json`);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9])("runs CI's component shard %i in Chromium and reports it", (n) => {
    const job = parseYaml(read(".github/workflows/ci.yml")).jobs[`components-${n}`];
    const run = (id) => job.steps.find((s) => s.id === id).run;
    expect(run("chromium")).toBe(INSTALL_CHROMIUM);
    expect(job.container).toBe(IN_IMAGE);
    // Both zones' component projects: the second zone every day for its screens (B-372).
    expect(run("test")).toContain(
      `--project web:components --project web:components:ny --project ui:components --shard=${n}/9`,
    );
    expect(run("test")).toContain(`--outputFile.json=ci-results/components-${n}.json`);
    expect(run("report")).toContain(`ci-results/components-${n}.json`);
  });

  it.each([...WORKFLOWS, ...ACTIONS])("%s installs Chromium only through the one script", (path) => {
    const text = read(path);
    expect(text).not.toMatch(/playwright\s+install|--with-deps/);
    const doc = parseYaml(text);
    const steps = path.includes("/workflows/") ? stepsOf(doc) : doc.runs.steps;
    const installs = steps.filter((s) => s.id === "chromium" || s.run?.includes("install-chromium"));
    // Exactly these keys: no `continue-on-error` that would hide a failed install, and an `if`
    // only to skip it in the Chromium image.
    for (const step of installs)
      expect(step).toEqual({
        id: "chromium",
        name: "Install Chromium",
        ...(step.if && { if: NO_IMAGE }),
        run: INSTALL_CHROMIUM,
      });
    if (!path.endsWith("/ci.yml")) return;
    const { jobs } = doc;
    const withBrowser = Object.keys(jobs).filter((name) => /^(components|browser|zone)-?/.test(name));
    expect(withBrowser.length).toBeGreaterThan(8);
    for (const name of withBrowser) {
      const chromium = jobs[name].steps.filter((s) => s.id === "chromium");
      expect(chromium).toHaveLength(1);
      // The component jobs run in the image when there is one; the browser jobs' Docker
      // stack needs the runner's own network, so they always install.
      const inImage = /^(zone-)?components-\d$/.test(name);
      expect(jobs[name].container, name).toBe(inImage ? IN_IMAGE : undefined);
      expect(chromium[0].if, name).toBe(inImage ? NO_IMAGE : undefined);
    }
    expect(jobs.plan.outputs.chromium_image).toBe("${{ steps.chromium-image.outputs.image }}");
    expect(jobs.plan.steps.find((s) => s.id === "chromium-image").run).toBe(
      'node scripts/ci/chromium-image.mjs available | tee -a "$GITHUB_OUTPUT"',
    );
  });

  describe("the Chromium install script", () => {
    const SCRIPT = "scripts/ci/install-chromium.sh";
    const INSTALL = "exec playwright install --with-deps chromium";
    const BOUND = 'Acquire::Retries "1";\nAcquire::http::Timeout "5";\nAcquire::https::Timeout "5";\n';

    let dir;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "install-chromium-"));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const stub = (name, body) =>
      writeFileSync(join(dir, "bin", name), "#!/bin/bash\nset -euo pipefail\n" + body, { mode: 0o755 });

    /**
     * Runs the real script with each install exiting by the next of "codes". Its apt folder is
     * a temp one: the stub sudo only writes or removes one file of apt.conf.d, there. Each
     * pnpm and apt-config call records the drop-ins it ran under.
     */
    const run = (...codes) => {
      for (const folder of ["bin", "etc", "calls"]) mkdirSync(join(dir, folder));
      stub(
        "sudo",
        [
          'if [ $# -ne 2 ]; then echo "unexpected: sudo $*" >&2; exit 97; fi',
          'case "$2" in /etc/apt/apt.conf.d/*) ;; *) echo "unexpected: sudo $*" >&2; exit 97 ;; esac',
          'file="$STUB_DIR/etc/$(basename "$2")"',
          'case "$1" in',
          '  tee) tee "$file" ;;',
          '  rm) rm "$file" ;;',
          '  *) echo "unexpected: sudo $*" >&2; exit 97 ;;',
          "esac",
        ].join("\n"),
      );
      const record = [
        'n=$(ls "$STUB_DIR/calls" | wc -l | tr -d " ")',
        'call="$STUB_DIR/calls/$n"',
        'echo "$(basename "$0") $*" > "$call"',
        'for f in "$STUB_DIR"/etc/*; do if [ -f "$f" ]; then cat "$f" >> "$call"; fi; done',
      ];
      stub("apt-config", record.join("\n"));
      stub(
        "pnpm",
        [
          ...record,
          'i=$(grep -l "^pnpm " "$STUB_DIR"/calls/* | wc -l | tr -d " ")',
          "codes=($STUB_CODES)",
          "exit $" + "{codes[$((i - 1))]:-98}",
        ].join("\n"),
      );
      const { status, stdout, stderr } = spawnSync("/bin/bash", [SCRIPT], {
        cwd: root,
        encoding: "utf8",
        env: { PATH: join(dir, "bin") + ":/usr/bin:/bin", STUB_DIR: dir, STUB_CODES: codes.join(" ") },
        timeout: 15_000,
      });
      const calls = readdirSync(join(dir, "calls"))
        .sort((a, b) => Number(a) - Number(b))
        .map((n) => {
          const [command, ...conf] = readFileSync(join(dir, "calls", n), "utf8").split("\n");
          return { command, conf: conf.join("\n") };
        });
      expect(stderr).toBe("");
      const warnings = stdout.split("\n").filter((line) => line.startsWith("::warning::"));
      return { status, warnings, calls };
    };

    const DUMP = "apt-config dump Acquire::Retries Acquire::http::Timeout Acquire::https::Timeout";
    const attempt = (conf) => [
      { command: DUMP, conf },
      { command: "pnpm " + INSTALL, conf },
    ];

    it("stops at a failed setup command", () => {
      expect(
        read(SCRIPT)
          .split("\n")
          .find((line) => line && !line.startsWith("#")),
      ).toBe("set -euo pipefail");
    });

    it("names its drop-in so that it wins over the image's", () => {
      // apt reads the folder in C order and the last setting wins, so ours sorts after the image's.
      const [, name] = read(SCRIPT).match(/^bound=\/etc\/apt\/apt\.conf\.d\/([\w-]+)$/m);
      expect(name > "zz-retries").toBe(true);
    });

    it("installs once under the bound when that passes", () => {
      const { status, warnings, calls } = run(0);
      expect(calls).toEqual(attempt(BOUND));
      expect(warnings).toEqual([]);
      expect(status).toBe(0);
    });

    it("installs once more without the bound, with one warning, when the first install fails", () => {
      const { status, warnings, calls } = run(100, 0);
      expect(calls).toEqual([...attempt(BOUND), ...attempt("")]);
      expect(warnings).toHaveLength(1);
      expect(status).toBe(0);
    });

    it("fails with the second install's exit code, and tries no third", () => {
      const { status, warnings, calls } = run(100, 7);
      expect(calls).toEqual([...attempt(BOUND), ...attempt("")]);
      expect(warnings).toHaveLength(1);
      expect(status).toBe(7);
    });
  });

  describe("the integration shards' Postgres", () => {
    let dir;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "start-postgres-"));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    /** Runs the real script against a docker whose pulls exit by the next of "codes". */
    const run = (codes, ready = 0) => {
      writeFileSync(
        join(dir, "docker"),
        `#!/bin/bash
echo "$*" >> "$STUB_DIR/calls"
case "$1" in
  pull) codes=($STUB_CODES); n=$(grep -c "^pull " "$STUB_DIR/calls"); exit "\${codes[$((n - 1))]:-1}" ;;
  exec) exit "$STUB_READY" ;;
esac
`,
        { mode: 0o755 },
      );
      const { status } = spawnSync("/bin/bash", ["scripts/ci/start-postgres.sh"], {
        cwd: root,
        encoding: "utf8",
        env: {
          PATH: `${dir}:/usr/bin:/bin`,
          STUB_DIR: dir,
          STUB_CODES: codes.join(" "),
          STUB_READY: String(ready),
          CI_PG_PASSWORD: "fictional",
          CI_PG_RETRY_SLEEP: "0",
          CI_PG_READY_SLEEP: "0",
        },
        timeout: 15_000,
      });
      const calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n");
      return {
        status,
        pulls: calls.filter((c) => c.startsWith("pull ")),
        ran: calls.find((c) => c.startsWith("run ")),
      };
    };

    it("comes from the first registry that gives it, the same image from each", () => {
      const refused = run([1, 1, 0]);
      expect(refused.status).toBe(0);
      expect(refused.pulls).toHaveLength(3);
      expect(new Set(refused.pulls.map((p) => p.split(" ").at(-1).split("/")[0])).size).toBe(3);
      expect(new Set(refused.pulls.map((p) => p.split("postgres:")[1])).size).toBe(1);
      expect(refused.pulls[0]).toMatch(/@sha256:[0-9a-f]{64}$/);
      expect(refused.ran).toContain(refused.pulls[2].split(" ").at(-1));
      expect(refused.ran).toContain("--publish 5435:5432");
    });

    it("fails the job, starting nothing, when every registry refuses twice", () => {
      const none = run([]);
      expect(none.status).toBe(1);
      expect(none.pulls).toHaveLength(6);
      expect(none.ran).toBeUndefined();
    });

    it("fails the job when Postgres never answers", () => {
      expect(run([0], 1).status).toBe(1);
    });

    it("is the version the local databases run", () => {
      const image = /^image=(.+)$/m.exec(read("scripts/ci/start-postgres.sh"))[1];
      expect(read("docker-compose.yml")).toContain(`image: ${image}\n`);
    });
  });

  it("reruns through the test job, with quarantine steps that can't fail the run", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    for (const name of [
      "unit-1",
      "unit-2",
      "integration-1",
      "integration-2",
      "integration-3",
      "integration-4",
      "components-1",
      "components-2",
      "components-3",
      "components-4",
      "components-5",
      "components-6",
      "components-7",
      "components-8",
      "components-9",
    ])
      expect(jobs[name].steps.find((s) => s.id === "test").run).toMatch(/^node scripts\/ci\/test-job\.mjs /);
    for (const [name, id] of [
      ["unit-1", "quarantine"],
      ["integration-1", "quarantine"],
      ["integration-1", "quarantine-browser"],
      ["components-1", "quarantine"],
    ]) {
      const step = jobs[name].steps.find((s) => s.id === id);
      expect(step.run).toContain("test-job.mjs --quarantine");
      expect(step["continue-on-error"]).toBe("true");
    }
    // One shard runs the quarantined tests, not every shard.
    for (const name of [
      "unit-2",
      "integration-2",
      "integration-3",
      "integration-4",
      "components-2",
      "components-3",
      "components-4",
      "components-5",
      "components-6",
      "components-7",
      "components-8",
      "components-9",
    ])
      expect(jobs[name].steps.some((s) => s.id === "quarantine")).toBe(false);
    for (const name of ["static", "lint", "lint-2", "build", "browser"])
      expect(jobs[name].outputs.started).toContain("steps.started");
  });

  // Each static check runs in one job, whole, and no step may fail quietly.
  it("runs the format, lint, types, docs budget and check areas between the static and lint jobs", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    const runs = (name) => jobs[name].steps.filter((s) => s.run).map((s) => s.run);
    // Each half leaves out folders the other one lints: what neither names is in both.
    const leftOut = ["lint", "lint-2"].map((name) => {
      const run = runs(name).find((r) => r.startsWith("pnpm lint"));
      return [...run.matchAll(/--ignore-pattern '([^']+)'/g)].map((m) => m[1]);
    });
    expect(leftOut.map((one) => one.length > 0)).toEqual([true, true]);
    for (const a of leftOut[0])
      for (const b of leftOut[1]) expect(a.startsWith(b) || b.startsWith(a), `${a} and ${b}`).toBe(false);
    expect(runs("static")).toEqual(
      expect.arrayContaining([
        "pnpm format:check",
        "pnpm typecheck",
        "pnpm docs:budget",
        "node scripts/project/check-areas.mjs lint",
      ]),
    );
    for (const name of ["static", "lint", "lint-2"])
      expect(jobs[name].steps.some((s) => s["continue-on-error"])).toBe(false);
  });

  it("runs in each unit shard exactly the projects the unit ceiling counts", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    for (const name of ["unit-1", "unit-2"]) {
      const { run } = jobs[name].steps.find((s) => s.id === "test");
      expect([...run.matchAll(/--project (\S+)/g)].map((m) => m[1]).sort()).toEqual(
        [...UNIT_PROJECTS].sort(),
      );
    }
  });

  it("hands both unit shards the plan's list of tooling tests to leave out", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    expect(jobs.plan.outputs.skip_tooling).toBe("${{ steps.tooling.outputs.skip_tooling }}");
    expect(jobs.plan.steps.find((s) => s.id === "tooling").run).toContain("scripts/ci/tooling-diff.mjs");
    for (const name of ["unit-1", "unit-2"])
      expect(jobs[name].env).toMatchObject({
        CARETOOK_CI_SKIP_TOOLING: "${{ needs.plan.outputs.skip_tooling }}",
      });
  });

  it("builds both targets in CI's build job, with no debug handle in either client", () => {
    const { build } = parseYaml(read(".github/workflows/ci.yml")).jobs;
    const run = (id) => build.steps.find((s) => s.id === id).run;
    expect(run("env")).toBe('node scripts/ci/env.mjs build >> "$GITHUB_ENV"');
    expect(run("budget")).toBe("pnpm build:budget");
    expect(run("native")).toBe("pnpm build:native");
    for (const dir of ["apps/web/build/budget/client", "apps/web/build/native/client"])
      expect(run("grep")).toContain(dir);
    expect(run("grep")).toContain("caretookSync");
    // grep on a missing directory finds nothing, which would pass.
    expect(run("grep")).toContain('test -d "$dir" ||');
  });

  it("builds the Android app in the build job, on the native build, when the plan says so", () => {
    const { plan, build } = parseYaml(read(".github/workflows/ci.yml")).jobs;
    expect(plan.outputs.android).toBe("${{ steps.android.outputs.android }}");
    expect(plan.steps.find((s) => s.id === "android").run).toContain("scripts/ci/android-diff.mjs");
    const ids = build.steps.map((s) => s.id);
    expect(ids.indexOf("android")).toBeGreaterThan(ids.indexOf("native"));
    const step = build.steps.find((s) => s.id === "android");
    expect(step.if).toContain("needs.plan.outputs.android == 'true'");
    expect(step["continue-on-error"]).toBeUndefined();
    expect(step.run).toMatch(/cap sync android[\s\S]*gradlew .*assembleDebug assembleRelease/);
  });

  it("runs the browser suite on the Docker stack, against a check build it serves itself", () => {
    const { browser } = parseYaml(read(".github/workflows/ci.yml")).jobs;
    expect(Number(browser["timeout-minutes"])).toBeLessThanOrEqual(35);
    expect(browser.services).toBeUndefined();
    expect(browser.steps.map((s) => s.id)).toEqual([
      "checkout",
      "setup",
      "env",
      "chromium",
      "stack",
      "migrate",
      "seed",
      "build",
      "serve",
      "powersync",
      "started",
      "suite",
      "report",
      "logs",
    ]);
    const run = (id) => browser.steps.find((s) => s.id === id).run;
    expect(run("env")).toContain('node scripts/ci/env.mjs browser >> "$GITHUB_ENV"');
    expect(run("stack")).toBe("pnpm datastore:up");
    expect(run("serve")).toContain("NODE_ENV=production");
    expect(run("serve")).toContain("--import ../../scripts/project/host-headers.mjs");
    expect(run("suite")).toBe("node scripts/ci/browser-job.mjs");
    expect(run("report")).toBe('node scripts/ci/browser-job.mjs report >> "$GITHUB_OUTPUT"');
    expect(browser.outputs.failures).toBe("${{ steps.report.outputs.failures }}");
    expect(browser.steps.find((s) => s.id === "report").if).toContain("!cancelled()");
  });

  it("runs the check-areas lint in CI's static job", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    const step = jobs.static.steps.find((s) => s.id === "check-areas");
    expect(step.run).toBe("node scripts/project/check-areas.mjs lint");
    expect(step.if).toBe("${{ !cancelled() }}");
  });

  it("gives each release suite run its own job, within one suite's limit", () => {
    const { jobs } = parseYaml(read(".github/workflows/ci.yml"));
    const capS = read("scripts/project/checks")
      .split("\n")
      .filter((line) => !line.startsWith("#"))
      .map((line) => line.trim().split(/\s+/))
      .filter((f) => f[3] === "yes")
      .reduce((sum, f) => sum + Number(f[1]), 0);
    for (const name of ["browser", "browser-2", "browser-3", "zone-browser"]) {
      const job = jobs[name];
      expect(Number(job["timeout-minutes"])).toBeLessThanOrEqual(35);
      expect(capS).toBeLessThan((Number(job["timeout-minutes"]) - 3) * 60);
      expect(job.steps.filter((s) => s.id === "suite")).toHaveLength(1);
      expect(job.steps.find((s) => s.id === "suite").run).toBe("node scripts/ci/browser-job.mjs");
    }
    const same = (name) => jobs[name].steps.map((s) => ({ ...s }));
    expect(same("browser-2")).toEqual(same("browser"));
    expect(same("browser-3")).toEqual(same("browser"));
    const zoneSteps = same("zone-browser").map((s) =>
      s.id === "env"
        ? { ...s, run: s.run.replace('node scripts/ci/env.mjs zone >> "$GITHUB_ENV"\n', "") }
        : s,
    );
    expect(zoneSteps).toEqual(same("browser"));
    for (const name of ["zone-browser", "zone-components-1", "zone-components-2"])
      expect(jobs[name].steps.find((s) => s.id === "env").run).toContain("env.mjs zone");
  });

  it("runs the deploy's steps in order", () => {
    const { steps } = parseYaml(read(".github/workflows/deploy-environment.yml")).jobs.deploy;
    expect(steps.map((s) => s.id)).toEqual([
      "guard",
      "checkout",
      "setup",
      "deploy-tools",
      "env",
      "vercel-pull",
      "vercel-build",
      "migrate",
      "roles",
      "powersync",
      "vercel-current",
      "vercel-deploy",
      "vercel-promote",
      "smoke",
      "rollback",
    ]);
    const run = Object.fromEntries(steps.map((s) => [s.id, s.run ?? s.uses]));
    expect(run.checkout).toMatch(/^actions\/checkout@[0-9a-f]{40}$/);
    expect(run.setup).toBe("./.github/actions/setup");
    expect(run.env).toBe('pnpm deploy:env "$DEPLOY_TARGET"');
    expect(run.migrate).toBe("pnpm datastore:migrate");
    expect(run.roles).toBe("pnpm db:roles");
    expect(run.powersync).toMatch(/^powersync deploy sync-config .*--instance-id/m);
    expect(run["vercel-pull"]).toMatch(/^vercel pull --yes --environment=production /);
    expect(run["vercel-build"]).toMatch(/^vercel build --prod /);
    expect(run.smoke).toBe('pnpm deploy:smoke "$DEPLOY_TARGET"');
  });

  describe("the deploy's promote and rollback", () => {
    const { steps, env: jobEnv } = parseYaml(read(".github/workflows/deploy-environment.yml")).jobs.deploy;
    const step = (id) => steps.find((s) => s.id === id);

    let dir;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "deploy-rollback-"));
      mkdirSync(join(dir, "bin"));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    /**
     * Runs the named steps' real scripts in order, each with its env resolved as Actions would
     * (secrets and vars faked, step outputs from the earlier steps' $GITHUB_OUTPUT). The stub
     * vercel records each call; `vercel inspect` answers with "live", or when that is null fails
     * printing "inspectError" (by default what the CLI prints for a 404: Vercel's DeploymentNotFound)
     * to stderr; `vercel deploy` prints the new URL; `vercel promote` fails printing "promoteError",
     * when given, to stderr.
     */
    const NOT_FOUND = `Error: Can't find the deployment "staging.example.com" under the context "caretook"`;
    const runSteps = (ids, { live, inspectError = NOT_FOUND, promoteError = "" }) => {
      writeFileSync(
        join(dir, "bin", "vercel"),
        [
          "#!/bin/bash",
          'echo "$*" >> "$STUB_DIR/calls"',
          'case "$1" in',
          '  inspect) if [ -n "$STUB_LIVE" ]; then printf \'{"id":"%s","url":"caretook-old.vercel.app"}\\n\' "$STUB_LIVE"; else echo "$STUB_INSPECT_ERROR" >&2; exit 1; fi ;;',
          "  deploy) echo https://caretook-new.vercel.app ;;",
          '  promote) if [ -n "$STUB_PROMOTE_ERROR" ]; then echo "$STUB_PROMOTE_ERROR" >&2; exit 1; fi ;;',
          "esac",
        ].join("\n"),
        { mode: 0o755 },
      );
      const outputs = {};
      const results = {};
      for (const id of ids) {
        const env = Object.fromEntries(
          Object.entries(step(id).env ?? {}).map(([name, value]) => [
            name,
            String(value).replace(
              /\$\{\{ *(\w+)\.([\w-]+)(?:\.outputs\.(\w+))? *\}\}/g,
              (all, kind, key, out) => {
                if (kind === "secrets")
                  return key === "APP_URL" ? "https://staging.example.com" : "fake-" + key;
                if (kind === "steps" && out) return outputs[key]?.[out] ?? "";
                throw new Error(`unexpected expression ${all}`);
              },
            ),
          ]),
        );
        const output = join(dir, `${id}.out`);
        writeFileSync(output, "");
        const { status, stdout } = spawnSync("/bin/bash", ["-e", "-c", step(id).run], {
          cwd: dir,
          encoding: "utf8",
          env: {
            PATH: join(dir, "bin") + ":" + process.env.PATH,
            STUB_DIR: dir,
            STUB_LIVE: live ?? "",
            STUB_INSPECT_ERROR: inspectError,
            STUB_PROMOTE_ERROR: promoteError,
            GITHUB_OUTPUT: output,
            VERCEL_ORG_ID: jobEnv.VERCEL_ORG_ID === "${{ vars.VERCEL_ORG_ID }}" ? "team_fake" : "",
            ...env,
          },
          timeout: 15_000,
        });
        outputs[id] = Object.fromEntries(
          readFileSync(output, "utf8")
            .split("\n")
            .filter(Boolean)
            .map((line) => line.split(/=(.*)/s).slice(0, 2)),
        );
        results[id] = { status, stdout };
      }
      let calls = [];
      try {
        calls = readFileSync(join(dir, "calls"), "utf8").trim().split("\n");
      } catch {
        // No call was made.
      }
      return { results, calls };
    };

    const TOKEN = "--token=fake-VERCEL_TOKEN";
    // Calls that name a deployment, not the linked project, need the team's scope (B-2054).
    const SCOPED = `--scope team_fake ${TOKEN}`;

    it("notes the live deployment, deploys, promotes that URL and rolls back to the one noted", () => {
      const { results, calls } = runSteps(["vercel-current", "vercel-deploy", "vercel-promote", "rollback"], {
        live: "dpl_previous",
      });
      expect(calls).toEqual([
        `inspect https://staging.example.com --format=json ${SCOPED}`,
        `deploy --prebuilt --prod ${TOKEN}`,
        `promote https://caretook-new.vercel.app --yes ${SCOPED}`,
        `rollback dpl_previous --yes ${SCOPED}`,
      ]);
      expect(results["vercel-current"].status).toBe(0);
      expect(results["vercel-promote"].status).toBe(0);
      // A rollback that worked still fails the job.
      expect(results.rollback.status).toBe(1);
    });

    it("passes the promote when the deploy already moved the domain (Vercel's 409, B-2059)", () => {
      const { results } = runSteps(["vercel-deploy", "vercel-promote"], {
        live: "dpl_previous",
        promoteError:
          "Error: The provided deploymentId (dpl_HroTMoKVhZEw) is already the current production deployment. (409)",
      });
      expect(results["vercel-promote"].status).toBe(0);
    });

    it.each([
      "Error: Not authorized (403)",
      "Error: Another promotion is in progress. (409)",
      "Error: Failed to remap all aliases to the requested deployment caretook-new.vercel.app (dpl_new)",
    ])("fails the promote on any other error: %s", (promoteError) => {
      const { results } = runSteps(["vercel-deploy", "vercel-promote"], {
        live: "dpl_previous",
        promoteError,
      });
      expect(results["vercel-promote"].status).not.toBe(0);
    });

    it("deploys with nothing live, and then fails its rollback without calling Vercel", () => {
      const { results, calls } = runSteps(["vercel-current", "vercel-deploy", "rollback"], { live: null });
      expect(results["vercel-current"].status).toBe(0);
      expect(results["vercel-current"].stdout).toMatch(/^::warning::/m);
      expect(results.rollback.status).toBe(1);
      expect(calls.filter((c) => c.startsWith("rollback"))).toEqual([]);
    });

    it("fails before deploying when the live deployment can't be read for any reason but not-found", () => {
      const { results } = runSteps(["vercel-current"], {
        live: null,
        inspectError:
          "Error: The token provided via `--token` argument is not valid. Please provide a valid token.",
      });
      expect(results["vercel-current"].status).not.toBe(0);
      expect(results["vercel-current"].stdout).toMatch(/^::error::/m);
    });

    it("rolls back after any failure once the deploy step succeeded, a failed promote included", () => {
      expect(step("rollback").if).toBe("failure() && steps.vercel-deploy.outcome == 'success'");
      expect(steps.at(-1).id).toBe("rollback");
      expect(step("vercel-deploy").run).not.toMatch(/\bpromote\b/);
    });
  });

  it("migrates and applies roles as the migrations role, in a deployed APP_ENV", () => {
    const steps = parseYaml(read(".github/workflows/deploy-environment.yml")).jobs.deploy.steps;
    for (const id of ["migrate", "roles"]) {
      const { env } = steps.find((s) => s.id === id);
      expect(env.MIGRATIONS_DATABASE_URL).toBe("${{ secrets.MIGRATIONS_DATABASE_URL }}");
      expect(env.APP_ENV).toBeTruthy();
      expect(env.DATABASE_URL).toBeUndefined();
    }
  });

  it("gives the env check every variable it knows", () => {
    const steps = parseYaml(read(".github/workflows/deploy-environment.yml")).jobs.deploy.steps;
    const { env } = steps.find((s) => s.id === "env");
    expect(Object.keys(env).sort()).toEqual([...DEPLOY_ENV_VARIABLES].sort());
  });

  it.each(WORKFLOWS)("%s names only secrets the env check knows or CI-only ones", (path) => {
    const known = new Set([...DEPLOY_ENV_VARIABLES, ...CI_ONLY_SECRETS]);
    const text = read(path);
    expect(secretsIn(text).filter((name) => !known.has(name))).toEqual([]);
    // Only `secrets.NAME`: no `secrets[...]` or the whole `secrets` object.
    expect(text).not.toMatch(/\bsecrets\s*\[|toJSON\(secrets\)/);
  });

  it.each(WORKFLOWS)("%s lists its secrets at the top", (path) => {
    const text = read(path);
    const top = header(text);
    expect(top).toMatch(/^# Secrets/m);
    for (const name of secretsIn(text)) expect(top).toMatch(new RegExp(`\\b${name}\\b`));
  });

  it.each([...WORKFLOWS, ...ACTIONS])("%s keeps expressions out of shell scripts", (path) => {
    // Inputs and secrets reach a script only through env (quoted "$VAR"), never `${{ }}` in `run`.
    const doc = parseYaml(read(path));
    const steps = path.includes("/workflows/") ? stepsOf(doc) : doc.runs.steps;
    for (const step of steps) if (step.run) expect(step.run).not.toContain("${{");
  });

  it.each([...WORKFLOWS, ...ACTIONS])("%s pins every third-party action to a commit", (path) => {
    const doc = parseYaml(read(path));
    const steps = path.includes("/workflows/") ? stepsOf(doc) : doc.runs.steps;
    for (const { uses } of steps) {
      if (!uses || uses.startsWith("./")) continue;
      expect(uses).toMatch(/^[\w.-]+(\/[\w.-]+)+@[0-9a-f]{40}$/);
    }
  });

  it.each([
    [".github/workflows/admin-grant.yml", ["email"]],
    [".github/workflows/remove-passkeys.yml", ["email", "reason"]],
    [".github/workflows/db-access.yml", ["email", "reason", "case"]],
    [".github/workflows/rotate-jwks.yml", ["reason"]],
  ])("%s keeps what the operator typed out of the log and the summary", (path, typed) => {
    const doc = parseYaml(read(path));
    const steps = stepsOf(doc);
    // Actions prints names and `with` as well as env and run.
    const printed = JSON.stringify([
      doc["run-name"],
      ...[doc, ...Object.values(doc.jobs), ...steps].map((s) => [s.name, s.env, s.with, s.run]),
    ]);
    expect(printed).not.toMatch(/inputs\.(email|reason|case)(?! \/\/)|inputs\s*\[|toJSON\(|github\.event\b/i);

    const runs = steps.map((s) => s.run ?? "").filter((run) => run.includes("pnpm"));
    expect(runs).toHaveLength(1);
    const code = runs[0]
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"));
    // The reads, then the mask over all of them, then everything else.
    const prelude = [
      ...typed.map((name) => `${name}=$(jq -r '.inputs.${name} // ""' "$GITHUB_EVENT_PATH")`),
      String.raw`printf '%s\n' ${typed.map((name) => `"$${name}"`).join(" ")} | tr '\r' '\n' \ `.trim(),
      // A line under 4 characters isn't masked: it could blank part of the encrypted blob.
      String.raw`| sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e '/^.\{4,\}/!d' -e 's/%/%25/g' -e 's/^/::add-mask::/'`,
    ];
    expect(code.slice(0, prelude.length)).toEqual(prelude);

    // pnpm prints a command with its arguments unless it's silent; nothing else uses the values,
    // but the check that a grant has a case id, which comes before the grant.
    const caseCheck = 'if [[ "$case" != *[![:space:]]* ]]; then';
    const rest = code.slice(prelude.length);
    const commands = rest.filter((line) => line.includes("pnpm"));
    expect(commands.length).toBeGreaterThan(0);
    for (const line of commands)
      expect(line).toMatch(/\bpnpm --silent (admin:grant|admin:remove-passkeys|db:access|auth:rotate-jwks) /);
    if (typed.includes("case")) {
      const at = rest.indexOf(caseCheck);
      expect(at).toBeGreaterThan(-1);
      expect(rest.slice(at + 1, at + 4)).toEqual([expect.stringMatching(/^echo "::error::/), "exit 1", "fi"]);
      expect(rest.findIndex((line) => line.includes("db:access grant"))).toBeGreaterThan(at);
      expect(commands.filter((line) => line.includes('--case "$case"'))).toEqual([
        expect.stringContaining("db:access grant"),
      ]);
      const { case: input } = doc.on.workflow_dispatch.inputs;
      expect(input.type).toBe("string");
      // A revoke has none.
      expect(input.required).toBeUndefined();
    }
    for (const line of rest.filter((l) => !commands.includes(l) && l !== caseCheck))
      expect(line).not.toMatch(/\$\{?(email|reason|case)\b/i);
  });

  it("mails the first account's code to a secret address, never an input, and not on the demo", () => {
    const doc = parseYaml(read(".github/workflows/first-account.yml"));
    expect(Object.keys(doc.on.workflow_dispatch.inputs)).toEqual(["environment"]);
    expect(doc.on.workflow_dispatch.inputs.environment.options).toEqual(["staging", "production"]);
    const [job, ...others] = Object.values(doc.jobs);
    expect(others).toEqual([]);
    // The environment's required reviewer holds production's run.
    expect(job.environment).toBe("${{ inputs.environment }}");
    const step = job.steps.at(-1);
    expect(step.env.FIRST_ACCOUNT_EMAIL).toBe("${{ secrets.FIRST_ACCOUNT_EMAIL }}");
    expect(step.env.APP_ENV).toBe("${{ inputs.environment }}");
    expect(step.run).toBe("pnpm --silent admin:first-account");
  });

  it("seeds staging only, and grants run in the chosen environment", () => {
    expect(parseYaml(read(".github/workflows/seed-staging.yml")).jobs.seed.environment).toBe("staging");
    // The reset is staging's alone too, behind a typed confirmation, and never beside a seed run.
    const reset = parseYaml(read(".github/workflows/reset-staging.yml"));
    expect(reset.on.workflow_dispatch.inputs.environment.options).toEqual(["staging", "demo"]);
    expect(reset.jobs.reset.environment).toBe("${{ inputs.environment }}");
    expect(reset.jobs.reset.if).toContain("inputs.confirm == inputs.environment");
    expect(reset.on.workflow_dispatch.inputs.confirm.required).toBe("true");
    expect(reset.concurrency.group).toBe("seed-staging");
    expect(reset.jobs.reset.steps.at(-1).env.APP_ENV).toBe("${{ inputs.environment }}");
    // Both seed with the server's INVITE_LINK_KEY, so seeded links open on staging (B-830).
    const seedStep = parseYaml(read(".github/workflows/seed-staging.yml")).jobs.seed.steps.at(-1);
    for (const step of [seedStep, reset.jobs.reset.steps.at(-1)]) {
      expect(step.env.INVITE_LINK_KEY).toBe("${{ secrets.INVITE_LINK_KEY }}");
    }
    for (const path of [
      ".github/workflows/admin-grant.yml",
      ".github/workflows/remove-passkeys.yml",
      ".github/workflows/rotate-jwks.yml",
    ]) {
      const doc = parseYaml(read(path));
      expect(doc.on.workflow_dispatch.inputs.environment.options).toEqual(["staging", "production", "demo"]);
    }
    const dbAccess = parseYaml(read(".github/workflows/db-access.yml"));
    expect(dbAccess.on.workflow_dispatch.inputs.environment.options).toEqual(["staging", "production"]);
  });
});

describe("the docs site's own Vercel deploys", () => {
  const config = JSON.parse(read("apps/docs/vercel.json"));

  /** Vercel's rule: a branch deploys if any pattern it matches is true, or if it matches none. */
  const deploys = (branch) => {
    const matched = Object.entries(config.git.deploymentEnabled).filter(([glob]) =>
      matchesGlob(branch, glob),
    );
    return matched.length === 0 || matched.some(([, on]) => on);
  };

  it("publish main and staging, and no other branch", () => {
    expect(["main", "staging"].filter(deploys)).toEqual(["main", "staging"]);
    const others = ["dev", "prd/docs", "slice/docs/1", "hotfix/main", "rc/20261214-1554", "staging-2"];
    expect(others.filter(deploys)).toEqual([]);
  });

  it("leave the app's off", () => {
    expect(JSON.parse(read("apps/web/vercel.json")).git).toEqual({ deploymentEnabled: false });
  });

  it("keep search engines off both staging hosts, and only those", () => {
    // help-staging is the address (B-2232); docs-staging served staging before the move and stays noindex while it answers.
    const noindex = config.headers
      .filter(({ headers }) =>
        headers.some(({ key, value }) => key === "X-Robots-Tag" && value === "noindex"),
      )
      .flatMap(({ has }) =>
        (has ?? [{ type: "host", value: "*" }]).map(({ type, value }) => `${type}:${value}`),
      );
    expect(noindex.sort()).toEqual(["host:docs-staging.caretook.com", "host:help-staging.caretook.com"]);
  });

  it("build with the repo's Node major", () => {
    const docs = JSON.parse(read("apps/docs/package.json"));
    expect(docs.engines.node).toBe(`${read(".nvmrc").trim().split(".")[0]}.x`);
  });

  describe("skip a push that leaves the help site as it was", () => {
    let dir;
    const git = (...args) =>
      execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
        cwd: dir,
        encoding: "utf8",
      }).trim();
    const commit = (path, text) => {
      writeFileSync(join(dir, path), text);
      git("add", ".");
      git("commit", "-qm", "test: a change");
      return git("rev-parse", "HEAD");
    };
    /** The command's exit, run where Vercel runs it: 0 skips the build, 1 builds. */
    const ignore = (previous) =>
      spawnSync("/bin/bash", ["-c", config.ignoreCommand], {
        cwd: join(dir, "apps/docs"),
        env: { PATH: process.env.PATH, ...(previous !== undefined && { VERCEL_GIT_PREVIOUS_SHA: previous }) },
      }).status;

    let published;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "docs-skip-"));
      mkdirSync(join(dir, "apps/docs"), { recursive: true });
      git("init", "-q");
      published = commit("apps/docs/page.mdx", "one");
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("skips when only other files changed", () => {
      commit("app.ts", "one");
      expect(ignore(published)).toBe(0);
    });

    it("builds a change made several commits before the push's last", () => {
      commit("apps/docs/page.mdx", "two");
      commit("app.ts", "one");
      expect(ignore(published)).toBe(1);
    });

    it("builds with nothing to compare: no deployment yet, or one outside the shallow clone", () => {
      expect(ignore("")).toBe(1);
      expect(ignore(undefined)).toBe(1);
      expect(ignore("0123456789abcdef0123456789abcdef01234567")).toBe(1);
    });
  });
});

describe("the pinned deploy tools", () => {
  const manifest = JSON.parse(read("tools/deploy/package.json"));
  const settings = read("tools/deploy/pnpm-workspace.yaml");

  it("pin both CLIs exactly, with a lockfile and their own day-long release wait", () => {
    expect(Object.keys(manifest.dependencies).sort()).toEqual(["powersync", "vercel"]);
    for (const version of Object.values(manifest.dependencies)) expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    const lock = read("tools/deploy/pnpm-lock.yaml");
    for (const [name, version] of Object.entries(manifest.dependencies))
      expect(lock).toContain(`${name}@${version}`);
    expect(settings).toMatch(/^minimumReleaseAge: 1440$/m);
    // Its own workspace root: listing packages would pull others into its install.
    expect(settings).not.toMatch(/^packages:/m);
  });

  it("stay out of the repo's workspace", () => {
    expect(read("pnpm-workspace.yaml")).not.toMatch(/tools\//);
  });

  it("are installed frozen and on the PATH before the deploy runs a CLI", () => {
    const steps = parseYaml(read(".github/workflows/deploy-environment.yml")).jobs.deploy.steps;
    const install = steps.findIndex((s) => s.id === "deploy-tools");
    expect(steps[install].run).toContain("pnpm --dir tools/deploy install --frozen-lockfile");
    expect(steps[install].run).toContain(
      '"$GITHUB_WORKSPACE/tools/deploy/node_modules/.bin" >> "$GITHUB_PATH"',
    );
    const first = steps.findIndex((s) => /^\s*(?:.*\$\()?(vercel|powersync) /m.test(s.run ?? ""));
    expect(first).toBeGreaterThan(install);
  });

  it("leave the setup action without a CLI versions file", () => {
    expect(read(".github/actions/setup/action.yml")).not.toMatch(/cli-versions|GITHUB_ENV/);
    expect(() => read(".github/cli-versions.env")).toThrow();
  });

  it.each(WORKFLOWS)("leave %s with no pnpm dlx", (path) => {
    expect(read(path)).not.toMatch(/\bpnpm (?:--silent )?dlx\b/);
  });
});

describe("the CodeQL workflow (B-3205)", () => {
  const text = read(".github/workflows/codeql.yml");
  const doc = parseYaml(text);

  it("runs on pushes to staging, main and candidates, weekly and by hand, never on a pull request", () => {
    expect(Object.keys(doc.on).sort()).toEqual(["push", "schedule", "workflow_dispatch"]);
    expect(doc.on.push).toEqual({ branches: ["staging", "main", "ci/candidate/**"] });
    expect(doc.on.schedule).toEqual([{ cron: "41 7 * * 1" }]);
    // A dropped run could be the one with the Swift change.
    expect(doc).not.toHaveProperty("concurrency");
  });

  it("holds no secret, and only the scans may upload results", () => {
    expect(secretsIn(text)).toEqual([]);
    expect(doc.permissions).toEqual({ contents: "read" });
    const scan = { contents: "read", "security-events": "write" };
    expect(doc.jobs.plan.permissions).toEqual({ contents: "read", "pull-requests": "read" });
    expect(doc.jobs.analyze.permissions).toEqual(scan);
    expect(doc.jobs.swift.permissions).toEqual(scan);
  });

  it("reads JS/TS, the workflows and Java without a build, and builds Swift itself", () => {
    expect(doc.jobs.analyze.strategy.matrix.language).toEqual([
      "javascript-typescript",
      "actions",
      "java-kotlin",
    ]);
    const init = (job) => job.steps.find((s) => s.uses?.startsWith("github/codeql-action/init@")).with;
    expect(init(doc.jobs.analyze)["build-mode"]).toBe("none");
    expect(init(doc.jobs.swift)).toEqual({ languages: "swift", "build-mode": "manual" });
  });

  it("installs, syncs and builds the packages before CodeQL watches the app's build", () => {
    const steps = doc.jobs.swift.steps.map((s) => s.id ?? s.uses.replace(/@.*/, ""));
    expect(steps).toEqual([
      "actions/checkout",
      "./.github/actions/setup",
      "sync",
      "packages",
      "github/codeql-action/init",
      "app",
      "github/codeql-action/analyze",
    ]);
  });

  it("uploads to the ref the plan job names", () => {
    for (const job of [doc.jobs.analyze, doc.jobs.swift]) {
      expect(job.if).toContain("needs.plan.outputs.ref != ''");
      expect(job.steps.at(-1).with).toMatchObject({
        ref: "${{ needs.plan.outputs.ref }}",
        sha: "${{ github.sha }}",
      });
    }
  });

  describe("where the results go", () => {
    let dir;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "codeql-ref-"));
      // A gh that lists the open pull requests into staging as its --jq prints them.
      writeFileSync(join(dir, "gh"), "#!/bin/sh\necho 'aaa 7'\necho 'bbb 8'\n", { mode: 0o755 });
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it.each([
      ["refs/heads/staging", "aaa", "refs/heads/staging"],
      ["refs/heads/ci/candidate/rc-1", "bbb", "refs/pull/8/head"],
      ["refs/heads/ci/candidate/prd-topic", "ccc", ""],
    ])("%s at %s: %s", (ref, sha, expected) => {
      const out = join(dir, "output");
      const { run } = doc.jobs.plan.steps.find((s) => s.id === "ref");
      const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, REF: ref, SHA: sha, REPO: "o/r" };
      const result = spawnSync("bash", ["-eo", "pipefail", "-c", run], {
        env: { ...env, GITHUB_OUTPUT: out },
      });
      expect(result.status).toBe(0);
      expect(readFileSync(out, "utf8").trim()).toBe(`ref=${expected}`);
    });
  });

  describe("on a push", () => {
    let dir;
    const git = (cwd, ...args) =>
      execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...args], {
        cwd,
        encoding: "utf8",
      }).trim();

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), "codeql-"));
      mkdirSync(join(dir, "origin"));
      git(join(dir, "origin"), "init", "-q", "-b", "staging");
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    /** Commits `path` to the origin and returns the commit. */
    const commit = (path) => {
      const origin = join(dir, "origin");
      mkdirSync(join(origin, path, ".."), { recursive: true });
      writeFileSync(join(origin, path), path);
      git(origin, "add", "-A");
      git(origin, "commit", "-q", "--no-verify", "-m", path);
      return git(origin, "rev-parse", "HEAD");
    };

    /** Runs the step on a shallow clone of the origin's tip, as checkout leaves it. */
    const swiftFor = (event, before, ref = "refs/heads/staging") => {
      git(dir, "clone", "-q", "--depth=1", "-b", ref.slice(11), `file://${join(dir, "origin")}`, "clone");
      const out = join(dir, "output");
      writeFileSync(out, "");
      const { run } = doc.jobs.plan.steps.find((s) => s.id === "swift");
      const env = { ...process.env, EVENT: event, REF: ref, BEFORE: before, GITHUB_OUTPUT: out };
      expect(spawnSync("bash", ["-eo", "pipefail", "-c", run], { cwd: join(dir, "clone"), env }).status).toBe(
        0,
      );
      return readFileSync(out, "utf8").trim();
    };

    it("skips Swift when nothing it is built from changed", () => {
      const before = commit("README.md");
      commit("apps/web/app/root.tsx");
      expect(swiftFor("push", before)).toBe("swift=false");
    });

    it.each(["apps/web/ios/App/App/App.swift", "pnpm-lock.yaml", ".github/workflows/codeql.yml"])(
      "scans Swift when %s changed, even before the push's last commit",
      (path) => {
        const before = commit("README.md");
        commit(path);
        commit("docs/later.md");
        expect(swiftFor("push", before)).toBe("swift=true");
      },
    );

    it.each([
      ["apps/web/app/root.tsx", "swift=false"],
      ["pnpm-lock.yaml", "swift=true"],
    ])("compares a candidate, always a new ref, with staging: %s, %s", (path, expected) => {
      commit("README.md");
      git(join(dir, "origin"), "checkout", "-q", "-b", "ci/candidate/rc-1");
      commit(path);
      expect(swiftFor("push", "0".repeat(40), "refs/heads/ci/candidate/rc-1")).toBe(expected);
    });

    it("scans Swift on a new branch, and on a weekly or manual run", () => {
      commit("README.md");
      expect(swiftFor("push", "0".repeat(40))).toBe("swift=true");
      rmSync(join(dir, "clone"), { recursive: true });
      expect(swiftFor("schedule", "")).toBe("swift=true");
    });
  });
});

describe("the production watch workflow", () => {
  const text = read(".github/workflows/watch.yml");
  const doc = parseYaml(text);
  const step = doc.jobs.watch.steps[0];

  it("runs every 6 hours (the fallback) and by hand, in the production-watch environment", () => {
    expect(doc.on.schedule).toEqual([{ cron: "23 */6 * * *" }]);
    expect(Object.keys(doc.on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    expect(doc.jobs.watch.environment).toBe("production-watch");
    expect(doc.jobs.watch["timeout-minutes"]).toBe("5");
  });

  it("exits 0 with a not-set-up line without APP_URL", () => {
    expect(step.run).toMatch(/if \[ -z "\$APP_URL" \]; then\s+echo "watch not set up"\s+exit 0/);
  });

  it("uses no action and no checkout, and holds no token permissions", () => {
    expect(text).toMatch(/^permissions: \{\}$/m);
    expect(doc.jobs.watch.permissions).toBeUndefined();
    expect(text).not.toMatch(/\buses:|checkout/);
  });

  it("sends HEALTH_SECRET and never CRON_SECRET", () => {
    expect(secretsIn(text).sort()).toEqual(["APP_URL", "HEALTH_SECRET"]);
    expect(text).not.toContain("CRON_SECRET");
  });
});

describe("vercel.json", () => {
  const config = JSON.parse(read("apps/web/vercel.json"));

  it("turns Vercel's Git deploys off (the Action deploys)", () => {
    expect(config.git).toEqual({ deploymentEnabled: false });
  });

  it("keeps the region, the outbox cron and the headers", () => {
    expect(config.regions).toEqual(["cle1"]);
    expect(config.crons).toEqual([
      { path: "/api/cron/outbox", schedule: "* * * * *" },
      { path: "/api/cron/calendar", schedule: "* * * * *" },
      { path: "/api/cron/files", schedule: "17 4 * * *" },
    ]);
    expect(config.headers.length).toBeGreaterThanOrEqual(2);
  });
});
