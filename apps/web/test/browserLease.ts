// Vitest's globalSetup for `web:components`: runs in Node once per run,
// before Chromium starts, and its teardown after Chromium closes.
//
// Component tests' Chromium counts against the same machine-wide `browser`
// lease as `risa browser`, so worktrees can't all start browsers together.
// The lease is the tool's, through the config's lease command (risa.json's
// `hooks.lease`): `<command> <kind> --label L --watch P` holds one, prints
// "lease <N> <dir>" once held, and releases when its stdin closes or P (this
// process) is gone, so even a SIGKILLed Vitest frees it.
//
// Only where the tool runs: the main checkout (worktrees sit inside its
// `.loops/`) has a `.loops/` folder. With none (CI, a plain clone) it takes no
// lease. With one, a lease command that's missing or can't run fails the run.
//
// The take names this checkout as its worktree (`--worktree`), so the run's
// two component projects (each runs this setup) join one lease rather than
// fill both of the machine's slots. CARETOOK_BROWSER_LEASE_WAIT, when set, is
// the take's limit in seconds (`--wait`; else the tool's, 20 minutes): past it
// the run fails, naming the wait, instead of waiting out a check's own limit.
//
// A run is held only while its browser tests run: the config's plugin
// (`browserLeasePlugin`, on the component projects) adds a reporter that frees
// the run's leases once its last browser test file ends, so a full run's
// integration tests and the rest of its close don't keep a slot. The teardown
// frees whatever is still held (a cancelled run). In watch mode the lease stays
// held to the close, since Vitest runs the global setup only once per process.
import { execFileSync, spawn, type ChildProcessByStdio } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import type { Reporter, TestProject, TestSpecification, Vitest } from "vitest/node";

type Release = () => Promise<void>;

/** This checkout's root (where risa.json sits). */
const REPO = fileURLToPath(new URL("../../../", import.meta.url));

/** The main checkout of the repo at `dir` (git's first worktree), or null outside git. */
export function mainCheckout(dir: string): string | null {
  try {
    const out = execFileSync("git", ["-C", dir, "worktree", "list", "--porcelain"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return /^worktree (.+)$/m.exec(out)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** The config's lease command, or an error saying why there's none. */
function leaseCommand(repo: string): string {
  const path = join(repo, "risa.json");
  let config: { hooks?: { lease?: unknown } };
  try {
    config = JSON.parse(readFileSync(path, "utf8")) as typeof config;
  } catch (error) {
    throw new Error(`browser lease: can't read ${path}: ${(error as Error).message}`, { cause: error });
  }
  const command = config.hooks?.lease;
  if (typeof command !== "string" || !command.trim()) {
    throw new Error(`browser lease: ${path} has no hooks.lease command`);
  }
  return command;
}

export type HoldOptions = {
  kind?: string;
  label?: string;
  /** This checkout's root: the config's folder and the command's working directory. */
  repo?: string;
  /** The main checkout, whose `.loops/` says whether to take a lease at all. */
  main?: string | null;
  /** The pid the lease lives for (default: this process). */
  watch?: number;
  /** Seconds to wait for a free slot (default: CARETOOK_BROWSER_LEASE_WAIT, else the tool's). */
  wait?: number;
  env?: NodeJS.ProcessEnv;
  /** Where the command's own messages go (default: this process's stderr). */
  stderr?: (text: string) => void;
};

/**
 * CARETOOK_BROWSER_LEASE_WAIT as whole seconds, or undefined (the tool's own
 * wait) when unset or empty. Any other value that isn't a positive whole
 * number throws, naming the variable and the value.
 */
export function leaseWait(env: NodeJS.ProcessEnv = process.env): number | undefined {
  const raw = env.CARETOOK_BROWSER_LEASE_WAIT?.trim();
  if (!raw) return undefined;
  if (!/^\d+$/.test(raw) || Number(raw) === 0) {
    throw new Error(
      `browser lease: CARETOOK_BROWSER_LEASE_WAIT must be a positive whole number of seconds, not "${env.CARETOOK_BROWSER_LEASE_WAIT}"`,
    );
  }
  return Number(raw);
}

/**
 * Holds a lease through the config's command and resolves once it's held, with
 * its release; with no `.loops/` in the main checkout, resolves at once with
 * nothing held. Rejects if the command is missing or exits before holding one.
 */
export function holdLease({
  kind = "browser",
  label = "web:components",
  repo = REPO,
  main = mainCheckout(repo),
  watch = process.pid,
  env = process.env,
  wait = leaseWait(env),
  stderr,
}: HoldOptions = {}): Promise<{ held: boolean; release: Release }> {
  if (!main || !existsSync(join(main, ".loops"))) {
    return Promise.resolve({ held: false, release: async () => {} });
  }
  let command: string;
  try {
    command = leaseCommand(repo);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
  const args = [kind, "--label", label, "--watch", String(watch), "--worktree", resolve(repo)];
  if (wait !== undefined) args.push("--wait", String(wait));
  // As the core runs a hook (hooks.mjs): no `exec`, so a leading env assignment
  // or a compound command works too; the arguments go after its last word.
  const child = spawn("sh", ["-c", `${command} "$@"`, "lease", ...args], {
    cwd: repo,
    env,
    stdio: ["pipe", "pipe", stderr ? "pipe" : "inherit"],
  }) as ChildProcessByStdio<Writable, Readable, Readable | null>;
  if (stderr && child.stderr) {
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", stderr);
  }
  let exited = false;
  const gone = new Promise<void>((resolve) =>
    child.once("exit", () => {
      exited = true;
      resolve();
    }),
  );
  // Once only: the early release and the teardown both call it.
  let releasing: Promise<void> | undefined;
  const release: Release = () => {
    if (exited) return Promise.resolve();
    releasing ??= (child.stdin.end(), gone);
    return releasing;
  };
  return new Promise((resolve, reject) => {
    let out = "";
    let done = false;
    const fail = (why: string) => {
      if (done) return;
      done = true;
      reject(new Error(`no ${kind} lease: the lease command (${command}) ${why}`));
    };
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      out += chunk;
      if (!done && /^lease \d+ .+$/m.test(out)) {
        done = true;
        resolve({ held: true, release });
      }
    });
    // On `close`, not `exit`: `exit` can come before the child's output has
    // drained, so the failure would reach the caller before its messages do.
    child.once("close", (code, signal) =>
      fail(
        code === 75
          ? `gave up waiting ${wait === undefined ? "its own limit" : `${wait} s`} for a free slot (exit 75; the holders are listed above)`
          : `exited with ${code ?? signal}`,
      ),
    );
    child.once("error", (error) => fail(`couldn't run: ${error.message}`));
  });
}

// A run's held leases, on its Vitest instance: Vitest loads this file twice (the
// config's copy, with the plugin, and the global setup's), so a module variable
// can't carry them from one to the other.
const HELD = Symbol.for("caretook.browserLease.held");
type Holder = { [HELD]?: Set<Release> };
const heldBy = (vitest: object): Set<Release> => ((vitest as Holder)[HELD] ??= new Set());

/** Holds a lease for the run `vitest` is running, freed early by its reporter (`releaseAfterBrowsers`). */
export async function holdForRun(vitest: object, options?: HoldOptions): Promise<Release> {
  const lease = await holdLease(options);
  heldBy(vitest).add(lease.release);
  return lease.release;
}

/** Frees every lease the run holds. */
async function releaseRun(vitest: object) {
  const held = heldBy(vitest);
  const all = [...held];
  held.clear();
  await Promise.all(all.map((r) => r()));
}

/** Which projects' test files hold the lease: by default, those in browser mode. */
type Counts = (project: TestProject) => boolean;
const inBrowser: Counts = (project) => project.config.browser.enabled;

/**
 * A reporter that frees the run's leases once the last of its browser test
 * files ends (each file once per browser project that runs it), not at the
 * run's close. `counts` picks the projects whose files hold it (a test's
 * browser-free stand-in for browser mode).
 */
export function releaseAfterBrowsers(vitest: object, counts: Counts = inBrowser): Reporter {
  let left = 0;
  return {
    onTestRunStart(specifications: ReadonlyArray<TestSpecification>) {
      left = specifications.filter((spec) => counts(spec.project)).length;
    },
    async onTestModuleEnd(module) {
      if (left === 0 || !counts(module.project)) return;
      left -= 1;
      if (left === 0) await releaseRun(vitest);
    },
  };
}

const REPORTER = Symbol.for("caretook.browserLease.reporter");

/** A Vite plugin with Vitest's hook (Vitest's own typing of it reaches only `vitest/config`'s importers). */
type VitestPlugin = Plugin & { configureVitest(context: { vitest: Vitest }): void };

/** The component projects' plugin: adds `releaseAfterBrowsers`'s reporter to the run, once. */
export function browserLeasePlugin(counts: Counts = inBrowser): VitestPlugin {
  return {
    name: "caretook:browser-lease",
    configureVitest({ vitest }) {
      const marked = vitest as Vitest & { [REPORTER]?: true };
      if (vitest.config.watch || marked[REPORTER]) return;
      marked[REPORTER] = true;
      vitest.config.reporters.push(releaseAfterBrowsers(vitest, counts));
    },
  };
}

let release: Release | undefined;

export async function setup(project: TestProject) {
  release = await holdForRun(project.vitest);
}

export async function teardown() {
  await release?.();
}
