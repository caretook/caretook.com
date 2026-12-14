// The changed files check-body.sh's `vitest --changed BASE` sees when some of the diff is
// to pick no test: Vitest's own list (what git says changed since BASE, staged, modified
// or untracked) without the paths the file $CARETOOK_LEFT_OUT names, one per line from the
// repo's root. Vitest loads it by --experimental.vcsProvider.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** @param {string} root @param {string[]} args */
const git = (root, ...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter(Boolean);

export default {
  /** @param {{ root: string, changedSince?: string | boolean }} options */
  findChangedFiles({ root, changedSince }) {
    const leftOut = new Set(readFileSync(process.env.CARETOOK_LEFT_OUT ?? "", "utf8").split("\n"));
    const changed = [
      ...git(root, "diff", "--name-only", "-z", `${changedSince}...HEAD`),
      ...git(root, "diff", "--cached", "--name-only", "-z"),
      ...git(root, "ls-files", "-z", "--other", "--modified", "--exclude-standard"),
    ];
    return [...new Set(changed)].filter((f) => !leftOut.has(f));
  },
};
