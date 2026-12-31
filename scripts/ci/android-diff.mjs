// Whether a CI run builds the Android app. No other check compiles its Kotlin and Java, and
// the build adds minutes to its job, so a landing's run makes it only when the diff can change
// the result: the Android project, what `cap sync` writes into it (Capacitor's config and the
// packages) or how it is built. A candidate or a release run always does, and so does a diff
// GitHub can't give whole.
//
//   node scripts/ci/android-diff.mjs <ref name>   the workflow's plan job: prints
//   `android=true|false` for $GITHUB_OUTPUT (GITHUB_REPOSITORY, GITHUB_SHA and GH_TOKEN set),
//   and why on stderr.
//
// Node's own modules only: the plan job has no install.
import { pathToFileURL } from "node:url";

import { parseCiRef } from "./tiers.mjs";
import { changedSinceDev } from "./tooling-diff.mjs";

const REACHES_ANDROID =
  /^(apps\/web\/(android\/|capacitor\.config\.ts$|package\.json$)|pnpm-lock\.yaml$|pnpm-workspace\.yaml$|\.nvmrc$|scripts\/build\/native\.mjs$|scripts\/ci\/android-diff\.mjs$|\.github\/(workflows\/ci\.yml$|actions\/))/;

/** The tiers a release passes through: they build it whatever the diff. */
const WHOLE = ["candidate", "release"];

/**
 * The plan job's answer for a ref, and why.
 * @param {string} ref @param {() => Promise<string[] | null>} changedFiles
 */
export async function planAndroid(ref, changedFiles) {
  const tier = parseCiRef(ref)?.tier;
  if (!tier || WHOLE.includes(tier)) return { android: true, why: `the Android app: a ${tier ?? "ref"} run` };
  const changed = await changedFiles();
  if (!changed?.length) return { android: true, why: "the Android app: no diff from dev to go by" };
  const file = changed.find((f) => REACHES_ANDROID.test(f));
  return file
    ? { android: true, why: `the Android app: the diff has ${file}` }
    : { android: false, why: "no Android app: the diff can't change its build" };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GH_TOKEN: token } = process.env;
  const { android, why } = await planAndroid(process.argv[2] ?? "", () =>
    changedSinceDev({ repository, sha, token }),
  );
  console.error(why);
  console.log(`android=${android}`);
}
