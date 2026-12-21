// Tag the UI kit's version (`pnpm ui:tag`): another app installs the kit from
// that tag with pnpm's git install, so a tag is an exact version. Run by the
// person cutting a release, on a commit already on `origin/main`:
//
//   pnpm ui:tag           says what it would tag, and why not if it can't
//   pnpm ui:tag --push    creates `ui-v<version>` there and pushes it
//
// The version is `packages/ui/package.json`'s; raise it there (a change on
// `dev` that reaches `main` with a release) before tagging. Refuses when HEAD
// isn't on `origin/main`, the tag already exists, or git can't say either
// (offline, no access): it never tags on what it last fetched.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "../../..");

/** The kit's tag for a version. */
export const tagFor = (version) => `ui-v${version}`;

/**
 * What tagging would do, from what git says. Pure.
 * @param {{ version: string, onMain: boolean, tagExists: boolean }} state
 * @returns {{ ok: true, tag: string } | { ok: false, tag: string, why: string }}
 */
export function planTag({ version, onMain, tagExists }) {
  const tag = tagFor(version);
  if (!onMain) return { ok: false, tag, why: `HEAD is not on origin/main: tag a released commit` };
  if (tagExists)
    return { ok: false, tag, why: `${tag} already exists: raise packages/ui/package.json's version first` };
  return { ok: true, tag };
}

/**
 * Git in `repo`: its trimmed output and exit code, and on a failure what git said.
 * @returns {{ ok: boolean, code: number | null, out: string, error: string }}
 */
const git = (repo, args) => {
  try {
    const out = execFileSync("git", ["-C", repo, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return { ok: true, code: 0, out, error: "" };
  } catch (e) {
    const error = String(e.stderr || e.message || e).trim();
    return { ok: false, code: typeof e.status === "number" ? e.status : null, out: "", error };
  }
};

/** Git couldn't answer a question the tag depends on. */
class GitFailed extends Error {}

/** A git step's output; on a failure, `GitFailed` naming the step and git's words. */
const must = (result, step) => {
  if (!result.ok) throw new GitFailed(`${step} failed: ${result.error || `exit ${result.code}`}`);
  return result.out;
};

/**
 * The kit's version and what git says about HEAD and the tag, in `repo`. A
 * fetch, an ancestry check or a look at origin's tags that fails throws
 * `GitFailed`: stale facts could tag an unreleased commit, or a version
 * origin already has.
 */
export function readState(repo = ROOT) {
  const { version } = JSON.parse(readFileSync(join(repo, "packages/ui/package.json"), "utf8"));
  const ref = `refs/tags/${tagFor(version)}`;
  must(git(repo, ["fetch", "--quiet", "--tags", "origin", "main"]), "git fetch origin main");
  // Exit 1 means "not an ancestor"; any other failure is git failing.
  const ancestor = git(repo, ["merge-base", "--is-ancestor", "HEAD", "origin/main"]);
  if (!ancestor.ok && ancestor.code !== 1) must(ancestor, "git merge-base HEAD origin/main");
  const remote = must(git(repo, ["ls-remote", "--tags", "origin", ref]), "git ls-remote origin");
  const local = git(repo, ["rev-parse", "--verify", "--quiet", ref]).ok;
  return { version, onMain: ancestor.ok, tagExists: local || remote !== "" };
}

/** Run it: the exit code. */
export function main(argv = process.argv.slice(2), repo = ROOT, log = console.log) {
  const push = argv.includes("--push");
  let state;
  try {
    state = readState(repo);
  } catch (e) {
    if (!(e instanceof GitFailed)) throw e;
    log(`ui:tag refused: ${e.message}`);
    return 1;
  }
  const plan = planTag(state);
  if (!plan.ok) {
    log(`ui:tag refused: ${plan.why}`);
    return 1;
  }
  if (!push) {
    log(`ui:tag would create ${plan.tag} on HEAD and push it; run with --push to do it`);
    return 0;
  }
  const made = git(repo, ["tag", "-a", plan.tag, "-m", `UI kit ${plan.tag}`]);
  if (!made.ok) {
    log(`ui:tag: creating ${plan.tag} failed: ${made.error}`);
    return 1;
  }
  const pushed = git(repo, ["push", "origin", `refs/tags/${plan.tag}`]);
  if (!pushed.ok) {
    log(
      `ui:tag: pushing ${plan.tag} failed: ${pushed.error} (it exists locally: \`git push origin ${plan.tag}\`)`,
    );
    return 1;
  }
  log(`ui:tag: pushed ${plan.tag}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
