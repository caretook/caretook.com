// The slow tests of our own tooling, and the diffs whose unit shards leave them out (B-4688).
// They took a third of the unit shards' test seconds at every landing, while most landings
// touch no tooling. Each runs in CI unless every file of the diff is app code (isApp) that it
// doesn't read (its `reads`; tooling-diff.test.mjs holds that to what it imports). In doubt it
// runs: a path of no known kind, a diff GitHub can't give whole, an empty one, a candidate or a
// release run. A narrowed run and every run outside CI are untouched.
//
//   node scripts/ci/tooling-diff.mjs <ref name>   the workflow's plan job: prints
//   `skip_tooling=<file>,…` for $GITHUB_OUTPUT (GITHUB_REPOSITORY, GITHUB_SHA and GH_TOKEN
//   set), and why on stderr. The unit jobs pass it on as CARETOOK_CI_SKIP_TOOLING, which
//   vitest.config.ts reads (skippedTooling) and the verdict's unit ceiling counts.
//
// Node's own modules only: the plan job has no install.
import { pathToFileURL } from "node:url";

import { parseCiRef } from "./tiers.mjs";

const NONE = /(?!)/;

/**
 * Each slow tooling test, from scripts/ (its project's root), and the app code it reaches.
 * @type {readonly { file: string, reads: RegExp }[]}
 */
export const SLOW_TOOLING = [
  { file: "project/check-body.test.mjs", reads: NONE },
  { file: "project/check-body-picks.test.mjs", reads: NONE },
  { file: "project/check-body-steps.test.mjs", reads: NONE },
  { file: "project/project-data.test.mjs", reads: NONE },
  // The real powersync.ts, and the migrations and sync config a stack reads.
  { file: "project/stack.test.mjs", reads: /^(packages\/data\/(scripts|src\/db\/migrations)|powersync)\// },
  // The hooks' recordings guard loads the recording reader, and with it the scan rules, and the kept sheets' names.
  {
    file: "hooks.test.mjs",
    reads:
      /^(packages\/data\/src\/(?!services\/|models\/)|packages\/ui\/src\/|apps\/web\/(app\/lib\/scan|app\/routes\/dev\/scan-check\/sheet|test\/scan-recordings)\/)/,
  },
];

/**
 * App code no tooling test counts on by its kind: a file inside a package's folders (never
 * one at its root, a config or a package.json), or an area's or the brand's docs.
 */
const isApp = (/** @type {string} */ file) =>
  !/(^|\/)(package\.json|tsconfig[^/]*\.json|[^/]+\.config\.[^/]+)$/.test(file) &&
  /^((apps|packages)\/[^/]+\/[^/]+|powersync|docs\/(domain|brand))\//.test(file);

/**
 * The slow tooling tests a diff can't change the result of.
 * @param {string[] | null} changed the diff's paths, both sides of a move; null when unknown
 * @returns {string[]}
 */
export function toolingToSkip(changed) {
  if (!changed?.length || !changed.every(isApp)) return [];
  return SLOW_TOOLING.filter(({ reads }) => !changed.some((f) => reads.test(f))).map((t) => t.file);
}

/** The tests CARETOOK_CI_SKIP_TOOLING leaves out. A name that isn't a slow tooling test throws. */
export function skippedTooling(env = process.env) {
  const files = (env.CARETOOK_CI_SKIP_TOOLING ?? "").split(",").filter(Boolean);
  for (const f of files)
    if (!SLOW_TOOLING.some((t) => t.file === f))
      throw new Error(`CARETOOK_CI_SKIP_TOOLING: ${f} isn't one of scripts/ci/tooling-diff.mjs's tests`);
  return files;
}

/** GitHub's compare lists at most this many files: as many may be a cut list. */
export const MAX_COMPARED = 300;

/**
 * The paths a commit changes since it left `dev`, from GitHub's compare (the plan job's
 * checkout has no history), or null when they can't be had whole.
 * @param {{ repository?: string, sha?: string, token?: string }} at @param {typeof fetch} [fetchFn]
 * @returns {Promise<string[] | null>}
 */
export async function changedSinceDev({ repository, sha, token }, fetchFn = fetch) {
  if (!repository || !sha) return null;
  try {
    const answer = await fetchFn(`https://api.github.com/repos/${repository}/compare/dev...${sha}`, {
      headers: { Accept: "application/vnd.github+json", ...(token && { Authorization: `Bearer ${token}` }) },
      signal: AbortSignal.timeout(20_000),
    });
    if (!answer.ok) {
      console.error(`GitHub's compare with dev answered ${answer.status}`);
      return null;
    }
    const { files } = /** @type {{ files?: { filename: string, previous_filename?: string }[] }} */ (
      await answer.json()
    );
    if (!Array.isArray(files) || files.length >= MAX_COMPARED) return null;
    return files.flatMap((f) => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]);
  } catch (error) {
    console.error(`GitHub's compare with dev failed: ${error}`);
    return null;
  }
}

/** The tiers a release passes through: they run every test and every build, whatever the diff. */
export const WHOLE = ["candidate", "release"];

/**
 * The plan job's line for a ref, and why.
 * @param {string} ref @param {() => Promise<string[] | null>} changedFiles
 */
export async function planSkip(ref, changedFiles) {
  const tier = parseCiRef(ref)?.tier;
  if (!tier || WHOLE.includes(tier)) return { skip: [], why: `every tooling test: a ${tier ?? "ref"} run` };
  const changed = await changedFiles();
  const skip = toolingToSkip(changed);
  if (skip.length) return { skip, why: `the diff can't change ${skip.join(", ")}: left out` };
  return {
    skip,
    why: `every tooling test: ${changed?.length ? "the diff touches tooling" : "no diff from dev to go by"}`,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GH_TOKEN: token } = process.env;
  const { skip, why } = await planSkip(process.argv[2] ?? "", () =>
    changedSinceDev({ repository, sha, token }),
  );
  console.error(why);
  console.log(`skip_tooling=${skip.join(",")}`);
}
