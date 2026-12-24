// The guard that keeps scan recordings out of the repo, against a throwaway repo.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RECORDING_KIND } from "./checkRecordings.mjs";

const SCRIPT = fileURLToPath(new URL("./checkRecordings.mjs", import.meta.url));
const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** A recording of a made-up label's row, as the phone saves one. */
const recordingText = (extra = {}) =>
  JSON.stringify({
    kind: RECORDING_KIND,
    version: 1,
    day: "2026-12-23",
    frames: [{ at: 0, text: { lines: [{ text: "SAMPLEWOOD, AVERY" }], barcodes: [] } }],
    reads: [200],
    ...extra,
  });

let repo;
const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: "pipe" });
const stage = (path, text) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
  git("add", "-f", path);
};
const check = (which = "--staged") => spawnSync("node", [SCRIPT, which], { cwd: repo, encoding: "utf8" });

beforeAll(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), "recordings-guard-")));
  execFileSync("git", ["init", "-q", "-b", "dev", repo]);
  for (const [key, value] of [
    ["user.email", "test@example.com"],
    ["user.name", "Test"],
    ["commit.gpgsign", "false"],
  ])
    git("config", key, value);
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

describe("a staged recording", () => {
  it("is refused under any name and in any folder, and its text is never said", () => {
    for (const path of ["a.json", "docs/notes.txt", "apps/web/test/scan-recordings/A-1.json", "deep/er/x"]) {
      stage(path, recordingText());
      const { status, stdout, stderr } = check();
      expect(status).toBe(1);
      expect(stderr).toContain(path);
      expect(stdout + stderr).not.toMatch(/SAMPLEWOOD|AVERY/);
      git("rm", "-q", "--cached", path);
    }
  });

  it("is refused inside other JSON too", () => {
    stage("many.json", `{"all":[${recordingText()}]}`);
    expect(check().status).toBe(1);
    git("rm", "-q", "--cached", "many.json");
  });

  it("is told from what only names the kind", () => {
    stage("other.json", JSON.stringify({ kind: "something-else", note: RECORDING_KIND }));
    stage("code.ts", `export const KIND = "${RECORDING_KIND}";\n`);
    stage("plain.txt", "nothing\n");
    expect(check()).toMatchObject({ status: 0, stderr: "" });
  });

  it("is found by --all once committed, staged or not", () => {
    git("commit", "-q", "-m", "chore: others");
    expect(check("--all").status).toBe(0);
    stage("kept.json", recordingText());
    git("commit", "-q", "--no-verify", "-m", "chore: slipped in");
    expect(check().status).toBe(0);
    const all = check("--all");
    expect(all.status).toBe(1);
    expect(all.stderr).toContain("kept.json");
  });
});

describe("this repo", () => {
  it("tracks no recording that may not be in it", () => {
    const { status, stderr } = spawnSync("node", [SCRIPT, "--all"], { cwd: ROOT, encoding: "utf8" });
    expect(stderr).toBe("");
    expect(status).toBe(0);
  });
});
