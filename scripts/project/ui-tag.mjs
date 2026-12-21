// Tag the UI kit's version (`pnpm ui:tag`): another app installs the kit from
// that tag with pnpm's git install, so a tag is an exact version. Run by the
// person cutting a release, on a commit already on `origin/main`:
//
//   pnpm ui:tag           says what it would tag, and why not if it can't
//   pnpm ui:tag --push    creates `ui-v<version>` there and pushes it
//
// The version is `packages/ui/package.json`'s; raise it there (a change on
// `dev` that reaches `main` with a release) before tagging. Refuses when HEAD
// isn't on `origin/main` or the tag already exists.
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

/** Git in `repo`; its trimmed output, or null when it fails. */
const git = (repo, args) => {
  try {
    return execFileSync("git", ["-C", repo, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
};

/** The kit's version and what git says about HEAD and the tag, in `repo`. */
export function readState(repo = ROOT) {
  const { version } = JSON.parse(readFileSync(join(repo, "packages/ui/package.json"), "utf8"));
  git(repo, ["fetch", "--quiet", "--tags", "origin", "main"]);
  const onMain = git(repo, ["merge-base", "--is-ancestor", "HEAD", "origin/main"]) !== null;
  const tagExists =
    git(repo, ["rev-parse", "--verify", "--quiet", `refs/tags/${tagFor(version)}`]) !== null ||
    Boolean(git(repo, ["ls-remote", "--tags", "origin", `refs/tags/${tagFor(version)}`]));
  return { version, onMain, tagExists };
}

/** Run it: the exit code. */
export function main(argv = process.argv.slice(2), repo = ROOT, log = console.log) {
  const push = argv.includes("--push");
  const plan = planTag(readState(repo));
  if (!plan.ok) {
    log(`ui:tag refused: ${plan.why}`);
    return 1;
  }
  if (!push) {
    log(`ui:tag would create ${plan.tag} on HEAD and push it; run with --push to do it`);
    return 0;
  }
  if (git(repo, ["tag", "-a", plan.tag, "-m", `UI kit ${plan.tag}`]) === null) {
    log(`ui:tag: creating ${plan.tag} failed`);
    return 1;
  }
  if (git(repo, ["push", "origin", `refs/tags/${plan.tag}`]) === null) {
    log(`ui:tag: pushing ${plan.tag} failed (it exists locally: \`git push origin ${plan.tag}\`)`);
    return 1;
  }
  log(`ui:tag: pushed ${plan.tag}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main();
