#!/usr/bin/env node
// Makes the Caretook try ready to sign from GitHub's unsigned shell (.github/workflows/label-check-build.yml, artifact
// `caretook-try-unsigned`): the shell's web part holds a placeholder for staging's sync address, so the web part of
// the same commit is built here with the real one, STARTED IN THE SIMULATOR, and only then laid into the shell
// (ops/native-apps.md, "The Caretook try"). What goes in is the very folder that started. It signs and installs
// nothing: the last line is the unsigned app's path.
//
//   VITE_POWERSYNC_URL=<staging's> node scripts/build/tryShell.mjs <artifact folder>
//
// <artifact folder> holds `try-app.zip` and `try-commit.txt` (`gh run download`). It never prints the sync address.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildWebPart, nativeEnv, startInSimulator, TRY_ID, tryStep } from "./native.mjs";

/** The sync address GitHub's shells hold, as the real one isn't public. */
const PLACEHOLDER = "placeholder.invalid";

/** Why this checkout can't make the web part of the shell's commit, or null when it can. */
export const mismatch = ({ commit, head, changes }) => {
  if (!/^[0-9a-f]{40}$/.test(commit)) return "try-commit.txt names no commit";
  if (commit !== head) return `the shell is ${commit.slice(0, 9)}, this checkout ${head.slice(0, 9)}: check that commit out`;
  if (changes) return "this checkout has changes: its web part would not be the shell's commit";
  return null;
};

const files = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));

/** Puts the web part of `started`, the app the simulator ran, into `shell` in place of its own. */
export function layIn({ started, shell }) {
  const from = join(started, "public");
  const to = join(shell, "public");
  if (!existsSync(to)) throw new Error("the shell holds no web part");
  rmSync(to, { recursive: true });
  cpSync(from, to, { recursive: true });
  const left = files(shell).filter((path) => readFileSync(path).includes(PLACEHOLDER));
  if (left.length) throw new Error(`a placeholder is left in ${left.map((path) => path.slice(shell.length + 1)).join(", ")}`);
}

const run = (command, args, options = {}) => {
  const { status, error } = spawnSync(command, args, { stdio: "inherit", ...options });
  if (status !== 0) throw new Error(`${command} ${args[0]} failed${error ? `: ${error.message}` : ""}`);
};

async function main() {
  const [folder, ...rest] = process.argv.slice(2);
  if (!folder || folder.startsWith("--") || rest.length) throw new Error("usage: tryShell.mjs <artifact folder>");
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const web = `${root}apps/web/`;
  const from = resolve(folder);
  const git = (...args) => {
    const { status, stdout, stderr } = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
    if (status !== 0) throw new Error(`git ${args[0]} failed: ${stderr.trim()}`);
    return stdout.trim();
  };

  const env = nativeEnv({ platform: "ios", server: "staging" });
  if (env.VITE_POWERSYNC_URL.includes(PLACEHOLDER)) throw new Error("VITE_POWERSYNC_URL is the placeholder");
  const wrong = mismatch({
    commit: readFileSync(join(from, "try-commit.txt"), "utf8").trim(),
    head: git("rev-parse", "HEAD"),
    changes: git("status", "--porcelain"),
  });
  if (wrong) throw new Error(wrong);

  buildWebPart({ web, env, run });
  run("pnpm", ["exec", "cap", "sync", "ios"], { cwd: web, env });
  const started = await startInSimulator({ phone: tryStep(web), id: TRY_ID, web, env, run });

  const out = join(web, "build/try-shell");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  run("ditto", ["-x", "-k", join(from, "try-app.zip"), out]);
  const shell = join(out, "App.app");
  layIn({ started, shell });
  console.log(`tryShell: its web part started in the simulator and is in the shell; ready to sign:\n${shell}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`tryShell: ${error.message}`);
    process.exit(1);
  });
}
