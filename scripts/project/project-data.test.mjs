// Caretook's own data, checked in GitHub CI: the tool's project-data check (its
// `project-check` command, named by risa.json's tool.prd) on this checkout. CI
// runs the Vitest projects, not the tooling step that runs the check locally, so
// this test keeps it there; locally it is skipped, since `pnpm test:tooling` and
// the check's tooling step already ran it. No core path: the tool's own command.
//
// And Caretook's role docs, everywhere: every role split (the core's generic doc, then
// Caretook's additions), each merged doc opening with its title, and
// the sections the prompts and docs name, across the seam where Caretook's additions
// carry on from the generic text, through the tool's `doc` command.
import { execFile, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, readRisa } from "./risa.mjs";

const run = promisify(execFile);
// This checkout's own config, so the tool checks the files beside this test: on a
// machine with a machine config, a worktree's `risa` reads its main checkout's.
const env = { ...process.env, RISA_CONFIG: join(REPO_ROOT, "risa.json") };

describe.skipIf(!process.env.CI)("this checkout's project data", () => {
  it("passes the tool's project-data check", () => {
    const [cmd = "", ...args] = String(readRisa(REPO_ROOT).tool.prd).split(" ");
    const r = spawnSync(cmd, [...args, "project-check"], { cwd: REPO_ROOT, encoding: "utf8", env });
    expect(`${r.stdout}${r.stderr}`, "the check's lines").toContain("project-check: ok");
    expect(r.status).toBe(0);
  }, 60_000);
});

// The names other worktrees, the watchdog and GitHub share are built from the
// config's name (the lock, the markers, the launchd label com.caretook.prd-watchdog,
// the CI status context caretook-ci): an unsynced worktree, the loaded launchd job
// and the commit statuses already posted must still match, so the name stays.
describe("this checkout's shared names", () => {
  it("come from the name caretook", () => {
    expect(readRisa(REPO_ROOT).name).toBe("caretook");
  });
});

// The `risa` command runs the release risaVersion names; the tooling tests, the time gate,
// the tier data and the browser lease run the installed package. pin.package keeps the two together.
describe("this checkout's Risa", () => {
  it("is installed at the release risa.json pins", () => {
    const risa = readRisa(REPO_ROOT);
    const installed = JSON.parse(
      readFileSync(join(REPO_ROOT, "node_modules", String(risa.pin?.package), "package.json"), "utf8"),
    );
    expect(installed.version, "run `pnpm install`, or `risa pin <version>` to move both").toBe(
      risa.risaVersion,
    );
  });
});

describe("this checkout's role docs", () => {
  const risa = readRisa(REPO_ROOT);
  const [cmd = "", ...prd] = String(risa.tool.prd).split(" ");
  /** The tool's merged doc for a role, or one section of it (without pnpm's `$ <script>` line). */
  const doc = async (/** @type {string[]} */ ...args) =>
    (await run(cmd, [...prd, "doc", ...args], { cwd: REPO_ROOT, env, encoding: "utf8" })).stdout.replace(
      /^\$ .*\n/,
      "",
    );
  /** @type {[string, { additions?: string, replacement?: string }][]} */
  const allRoles = Object.entries(risa.roles);
  /** The roles with a doc of their own (a settings-only entry, like the coordinator's context limits, has none). */
  const roles = allRoles.filter(([, e]) => e.additions || e.replacement);

  it("every role is split: generic plus additions that exist, none a replacement", () => {
    expect(allRoles.filter(([, e]) => e.replacement)).toEqual([]);
    expect(roles.length).toBeGreaterThan(0);
    for (const [role, e] of roles)
      expect(existsSync(join(REPO_ROOT, String(e.additions))), `${role}'s additions`).toBe(true);
  });

  it("the loop additions open with a pointer to the doc command, left out of the merged text", async () => {
    expect(readFileSync(join(REPO_ROOT, "docs/agents/loop.md"), "utf8")).toMatch(/^<!-- .*`risa doc loop`/);
    expect(await doc("loop")).not.toContain("<!--");
  }, 30_000);

  it("each merged doc opens with its title and intro, the generic one first", async () => {
    const texts = await Promise.all(roles.map(([role]) => doc(role)));
    texts.forEach((text, i) => expect(text, roles[i]?.[0]).toMatch(/^# .+\n\n[^#\n-].+\n/));
  }, 30_000);

  it("the sections the prompts and docs name are in the merged text", async () => {
    // Headings only: Risa owns the wording under them, so a match on it breaks on each upgrade.
    /** @type {[string, string][]} */
    const sections = [
      ["loop", "Loop rules"],
      ["loop", "Tests"],
      ["loop", "Your worktree and stack"],
      ["orchestrator", "Models"],
      ["orchestrator", "Recovery"],
      ["orchestrator", "Rules across PRDs"],
      ["landing", "The check gate"],
      ["landing", "Docs at landing"],
      ["landing", "This project's steps"],
      ["check", "Browser checks"],
      ["check", "This project's steps"],
      ["planner", "Slice fields"],
      ["planner", "What to ask"],
      ["planner", "The skeptic pass"],
      ["backlog", "Deciding what's next"],
      ["machinery", "Worktrees and leases"],
      ["machinery", "The dispatcher"],
      ["machinery", "The context watch"],
      ["machinery", "Recorded sessions"],
      ["machinery", "The load gate"],
      ["orchestration", "Commit messages"],
    ];
    const texts = await Promise.all(sections.map(([role, heading]) => doc(role, heading)));
    texts.forEach((text, i) => {
      const [role, heading] = sections[i] ?? [];
      expect(text, `${role}'s ${heading}`).toMatch(/^#+ .+\n/);
      expect(text.split("\n", 1)[0], `${role}'s ${heading}`).toContain(heading);
    });
  }, 30_000);
});
