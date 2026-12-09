// The component tests' browser lease helper, through this repo's real lease
// command (risa.json's hooks.lease) on a throwaway lease root, so it never
// takes one of the machine's real leases.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { TestModule, TestSpecification, Vitest } from "vitest/node";
import { browserLeasePlugin, holdForRun, holdLease, leaseWait, releaseAfterBrowsers } from "./browserLease";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const LEASE = (JSON.parse(readFileSync(join(REPO, "risa.json"), "utf8")) as { hooks: { lease: string } })
  .hooks.lease;

/**
 * Whether this checkout can run its lease command: each word that names a
 * program or a path resolves. A clone without the tool (CI after the move to
 * an external Risa) skips the tests that need a real lease.
 */
function canRun(command: string, cwd: string): boolean {
  const [program, ...rest] = command.split(/\s+/).filter((w) => w && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
  if (!program) return false;
  const found = spawnSync("sh", ["-c", 'command -v "$1" >/dev/null', "x", program], { cwd }).status === 0;
  return found && rest.every((w) => !w.includes("/") || existsSync(resolve(cwd, w)));
}
const realLease = canRun(LEASE, REPO);

let root: string;
let main: string;
let leases: string;
let env: NodeJS.ProcessEnv;
const children: ChildProcess[] = [];
const releases: (() => Promise<void>)[] = [];
// The lease commands' own messages (a takeover, a missing command), kept out of
// the run's output; a test reads them where they matter.
let leaseErr = "";
const toLeaseErr = (text: string) => void (leaseErr += text);

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "browser-lease-test-")));
  main = join(root, "main");
  mkdirSync(join(main, ".loops"), { recursive: true });
  leases = join(root, "leases");
  env = {
    ...process.env,
    RISA_LEASE_ROOT: leases,
    RISA_LEASE_POLL: "1",
    RISA_BROWSER_SLOTS: "1",
    RISA_BROWSER_WAIT: "60",
  };
  for (const k of ["RISA_LEASES", "RISA_BROWSER_LEASES", "RISA_BROWSER_OLD_LEASES"]) delete env[k];
});
afterEach(async () => {
  for (const release of releases.splice(0)) await release();
  leaseErr = "";
  for (const c of children.splice(0)) if (c.exitCode === null && c.signalCode === null) c.kill("SIGKILL");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const held = (n = 1) => existsSync(join(leases, "browser", String(n)));
// Waits on a state (the lease's folder, a line of output) to come true.
const until = (cond: () => boolean) =>
  vi.waitFor(() => expect(cond()).toBe(true), { timeout: 10_000, interval: 50 });
const hold = async (opts: Parameters<typeof holdLease>[0] = {}) => {
  const lease = await holdLease({ repo: REPO, main, env, stderr: toLeaseErr, ...opts });
  releases.push(lease.release);
  return lease;
};
// A repo whose risa.json has the given hooks (for a missing or broken command).
const repoWith = (name: string, hooks: Record<string, string>) => {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "risa.json"), JSON.stringify({ name: "sample", hooks }));
  return dir;
};

describe.skipIf(!realLease)("the browser lease helper, through the real lease command", () => {
  it("holds a lease until released", async () => {
    const lease = await hold();
    expect(lease.held).toBe(true);
    expect(held()).toBe(true);
    await lease.release();
    expect(held()).toBe(false);
  });

  it("and a check's lease of the same kind exclude each other", async () => {
    // The check's: the tool's own lease, through the same command.
    const check = spawn("sh", ["-c", `${LEASE} "$@"`, "lease", "browser", "--label", "pnpm check"], {
      cwd: REPO,
      env: { ...env },
      stdio: ["pipe", "pipe", "ignore"],
    });
    children.push(check);
    let out = "";
    check.stdout.on("data", (d: Buffer) => (out += d.toString()));
    await until(() => /^lease 1 /m.test(out));

    let mine = false;
    const waiting = hold().then((lease) => ((mine = true), lease));
    // The helper is queued behind the check (lease.sh's waiting file), not holding.
    const waiters = join(leases, "browser", ".waiting");
    await until(() => existsSync(waiters) && readdirSync(waiters).length === 1);
    expect(mine).toBe(false);

    check.stdin.end();
    const lease = await waiting;
    expect(lease.held).toBe(true);
    expect(held()).toBe(true);
  });

  it("is one slot for a run's two component projects, held until both release", async () => {
    const two = { ...env, RISA_BROWSER_SLOTS: "2" };
    const first = await hold({ env: two, label: "web:components" });
    const second = await hold({ env: two, label: "web:components:ny" });
    expect([first.held, second.held]).toEqual([true, true]);
    expect([held(1), held(2)]).toEqual([true, false]);
    await first.release();
    expect(held(1)).toBe(true);
    await second.release();
    await until(() => !held(1));
  });

  it("gives up at CARETOOK_BROWSER_LEASE_WAIT behind another worktree's lease, naming the wait", async () => {
    const other = spawn(
      "sh",
      ["-c", `${LEASE} "$@"`, "lease", "browser", "--label", "pnpm check", "--worktree", join(root, "other")],
      { cwd: REPO, env: { ...env }, stdio: ["pipe", "pipe", "ignore"] },
    );
    children.push(other);
    let out = "";
    other.stdout.on("data", (d: Buffer) => (out += d.toString()));
    await until(() => /^lease 1 /m.test(out));
    await expect(hold({ env: { ...env, CARETOOK_BROWSER_LEASE_WAIT: "1" } })).rejects.toThrow(
      /gave up waiting 1 s for a free slot/,
    );
    expect(held(2)).toBe(false);
  });

  it("frees a run's lease once its last browser test file ends, before the run's close", async () => {
    const run = {};
    releases.push(await holdForRun(run, { repo: REPO, main, env, stderr: toLeaseErr }));
    const reporter = releaseAfterBrowsers(run);
    const browser = { config: { browser: { enabled: true } } };
    const node = { config: { browser: { enabled: false } } };
    const spec = (project: object) => ({ project }) as unknown as TestSpecification;
    const ended = (project: object) => reporter.onTestModuleEnd?.({ project } as unknown as TestModule);
    reporter.onTestRunStart?.([spec(browser), spec(node), spec(browser)]);
    await ended(browser);
    await ended(node);
    expect(held()).toBe(true);
    await ended(browser);
    expect(held()).toBe(false);
  });

  it("is released when the process it lives for exits", async () => {
    const vitest = spawn("sleep", ["60"], { stdio: "ignore" });
    children.push(vitest);
    await hold({ watch: vitest.pid });
    expect(held()).toBe(true);
    vitest.kill("SIGKILL");
    await until(() => !held());
  });

  it("takes over a dead holder's lease", async () => {
    mkdirSync(join(leases, "browser", "1"), { recursive: true });
    writeFileSync(
      join(leases, "browser", "1", "name"),
      `kind=browser\nworktree=${root}\ncheck=gone\npid=99999999\nstarted=${Math.floor(Date.now() / 1000)}\n`,
    );
    const lease = await hold();
    expect(lease.held).toBe(true);
    expect(held()).toBe(true);
    expect(leaseErr).toContain("99999999");
  });

  it("runs a command with a leading env assignment, or a compound one", async () => {
    // The real command, its paths made absolute, from another repo's config.
    const real = LEASE.split(" ")
      .map((w) => (w.includes("/") ? resolve(REPO, w) : w))
      .join(" ");
    for (const [i, lease] of [`SHAPED_LEASE=1 ${real}`, `true && ${real}`].entries()) {
      const repo = repoWith(`shaped-${i}`, { lease });
      const held1 = await hold({ repo });
      expect(held1.held).toBe(true);
      expect(held()).toBe(true);
      await held1.release();
      expect(held()).toBe(false);
    }
  });
});

describe("the browser lease helper", () => {
  it("reads CARETOOK_BROWSER_LEASE_WAIT as whole seconds, and refuses a bad one by name", () => {
    expect(leaseWait({})).toBeUndefined();
    expect(leaseWait({ CARETOOK_BROWSER_LEASE_WAIT: " " })).toBeUndefined();
    expect(leaseWait({ CARETOOK_BROWSER_LEASE_WAIT: "90" })).toBe(90);
    for (const bad of ["0", "-5", "soon", "1.5"]) {
      const read = () => leaseWait({ CARETOOK_BROWSER_LEASE_WAIT: bad });
      expect(read).toThrow("CARETOOK_BROWSER_LEASE_WAIT");
      expect(read).toThrow(`"${bad}"`);
    }
  });

  it("finds a command it can run, and not one it can't", () => {
    expect(canRun("sh -c true", REPO)).toBe(true);
    expect(canRun("A=1 sh", REPO)).toBe(true);
    expect(canRun("no-such-lease-command hold", REPO)).toBe(false);
    expect(canRun("bash scripts/no-such-lease.sh hold", REPO)).toBe(false);
  });

  it("fails loudly with no lease command, or one that can't run", async () => {
    await expect(holdLease({ repo: repoWith("none", {}), main, env, stderr: toLeaseErr })).rejects.toThrow(
      /no hooks\.lease/,
    );
    await expect(
      holdLease({
        repo: repoWith("broken", { lease: "no-such-lease-command" }),
        main,
        env,
        stderr: toLeaseErr,
      }),
    ).rejects.toThrow(/no browser lease: the lease command \(no-such-lease-command\) exited with 127/);
    expect(held()).toBe(false);
    // The shell's own complaint reaches the given sink, not the run's output.
    expect(leaseErr).toContain("no-such-lease-command");
  });

  it("fails only once the command's messages have all reached the sink", async () => {
    // A command whose last message comes after it has exited: a child still
    // holding its stderr writes it later.
    const script = join(root, "late-stderr.sh");
    writeFileSync(script, `(sleep 0.3; echo "late complaint" >&2) &\nexit 3\n`);
    const repo = repoWith("late-stderr", { lease: `sh ${script}` });
    await expect(holdLease({ repo, main, env, stderr: toLeaseErr })).rejects.toThrow(/exited with 3/);
    expect(leaseErr).toContain("late complaint");
  });

  it("adds its early release to a run once, and never in watch mode (the setup runs once per process)", () => {
    const configure = (watch: boolean) => {
      const vitest = { config: { watch, reporters: [] as unknown[] } };
      const plugin = browserLeasePlugin();
      for (let i = 0; i < 2; i++) plugin.configureVitest({ vitest: vitest as unknown as Vitest });
      return vitest.config.reporters.length;
    };
    expect(configure(false)).toBe(1);
    expect(configure(true)).toBe(0);
  });

  it("frees the lease before a real Vitest run closes", { timeout: 30_000 }, async () => {
    // A small run of Vitest itself: a "leased" project standing in for browser
    // mode, holding a stand-in lease through the real global setup path, and a
    // plain project after it. The stand-in marks its release in a file.
    const dir = join(root, "real-run");
    const repo = repoWith("real-run-repo", { lease: `sh ${join(root, "stand-in-lease.sh")}` });
    const released = join(root, "stand-in-released");
    writeFileSync(
      join(root, "stand-in-lease.sh"),
      `echo "lease 1 ${root}"\ncat >/dev/null\n: > "${released}"\n`,
    );
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "a.test.ts"), `test("a", () => {});\n`);
    writeFileSync(join(dir, "b.test.ts"), `test("b", () => {});\n`);
    writeFileSync(
      join(dir, "setup.ts"),
      `import { holdForRun } from ${JSON.stringify(fileURLToPath(new URL("./browserLease.ts", import.meta.url)))};
let release: (() => Promise<void>) | undefined;
export async function setup(project: { vitest: object }) {
  release = await holdForRun(project.vitest, ${JSON.stringify({ repo, main, env: { PATH: env.PATH } })});
}
export async function teardown() { await release?.(); }
`,
    );
    let atRunEnd: boolean | undefined;
    const { createVitest } = await import("vitest/node");
    const vitest = await createVitest(
      "test",
      {
        config: false,
        root: dir,
        watch: false,
        globals: true,
        reporters: [{ onTestRunEnd: () => void (atRunEnd = existsSync(released)) }],
        projects: [
          {
            plugins: [browserLeasePlugin((project) => project.name === "leased")],
            test: {
              name: "leased",
              root: dir,
              include: ["a.test.ts"],
              globals: true,
              globalSetup: ["./setup.ts"],
            },
          },
          { test: { name: "plain", root: dir, include: ["b.test.ts"], globals: true } },
        ],
      },
      { cacheDir: join(root, "vite-cache") },
    );
    try {
      await vitest.start();
      expect(vitest.state.getCountOfFailedTests()).toBe(0);
    } finally {
      await vitest.close();
    }
    expect(atRunEnd).toBe(true);
  });

  it("takes no lease, and runs no command, with no .loops/ in the main checkout", async () => {
    const plain = join(root, "plain");
    mkdirSync(plain, { recursive: true });
    const lease = await holdLease({ repo: repoWith("none2", {}), main: plain, env, stderr: toLeaseErr });
    expect(lease.held).toBe(false);
    expect(held()).toBe(false);
    await lease.release();
  });
});
