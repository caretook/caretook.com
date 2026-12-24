// The recordings folder: where it is, what it refuses, and who may read it.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RECORDINGS_ENV, recordingsDir, withTempDir, writeRaw } from "./recordingsDir.mjs";

const MODULE = fileURLToPath(new URL("./recordingsDir.mjs", import.meta.url));
const NAME = "0f8fad5b-d9cb-469f-a165-70867728950e.json";
const mode = (path) => statSync(path).mode & 0o777;

let root;
beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "recordings-dir-")));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("the recordings folder", () => {
  it("is under the home folder unless the setting names another", () => {
    const home = join(root, "home");
    expect(recordingsDir({}, home)).toBe(join(home, ".caretook", "scan-recordings"));
    expect(recordingsDir({ [RECORDINGS_ENV]: join(root, "elsewhere") }, home)).toBe(join(root, "elsewhere"));
  });

  it("is refused inside a git checkout, there already or still to be made", () => {
    const repo = join(root, "repo");
    execFileSync("git", ["init", "-q", repo]);
    mkdirSync(join(repo, "there"));
    for (const inside of [repo, join(repo, "there"), join(repo, "not", "yet"), join(repo, ".git", "kept")]) {
      expect(() => recordingsDir({ [RECORDINGS_ENV]: inside })).toThrow(/inside a git checkout/);
    }
    expect(existsSync(join(repo, "not"))).toBe(false);
  });

  it("is refused when git can't say whether the place is in a checkout: only 'not a repository' means no", () => {
    const repo = join(root, "unsure");
    execFileSync("git", ["init", "-q", repo]);
    const before = process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER;
    process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER = "1";
    try {
      expect(() => recordingsDir({ [RECORDINGS_ENV]: join(repo, "kept") })).toThrow(/couldn't tell/);
      expect(existsSync(join(repo, "kept"))).toBe(false);
      // Outside every repository git still says so plainly.
      expect(recordingsDir({ [RECORDINGS_ENV]: join(root, "plain") })).toBe(join(root, "plain"));
    } finally {
      if (before === undefined) delete process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER;
      else process.env.GIT_TEST_ASSUME_DIFFERENT_OWNER = before;
    }
  });

  it("leaves no half-written recording under a recording's name", () => {
    const dir = recordingsDir({ [RECORDINGS_ENV]: join(root, "whole") });
    writeRaw(dir, NAME, "{}");
    expect(readdirSync(dir)).toEqual([NAME]);
  });

  it("and a file written to it are for their owner only, a folder that was open before too", () => {
    const open = join(root, "open");
    mkdirSync(open, { mode: 0o755 });
    const dir = recordingsDir({ [RECORDINGS_ENV]: open });
    expect(mode(dir)).toBe(0o700);
    expect(mode(writeRaw(dir, NAME, "{}"))).toBe(0o600);
    expect(() => writeRaw(dir, "../out.json", "{}")).toThrow();
  });
});

describe("the folder for files on their way", () => {
  const leftIn = (dir) => readdirSync(dir).filter((name) => name.startsWith(".pull-"));

  it("is the owner's only, and gone after a normal end and after a throw", async () => {
    const dir = recordingsDir({ [RECORDINGS_ENV]: join(root, "temp") });
    await withTempDir(dir, (temp) => {
      expect(mode(temp)).toBe(0o700);
      expect(leftIn(dir)).toHaveLength(1);
    });
    expect(leftIn(dir)).toEqual([]);
    await expect(
      withTempDir(dir, () => {
        throw new Error("a copy failed");
      }),
    ).rejects.toThrow("a copy failed");
    expect(leftIn(dir)).toEqual([]);
  });

  it("is gone after the process is told to stop", async () => {
    const dir = recordingsDir({ [RECORDINGS_ENV]: join(root, "stopped") });
    const script = `import { withTempDir } from ${JSON.stringify(MODULE)};
      await withTempDir(${JSON.stringify(dir)}, () => { console.log("in"); return new Promise((done) => setTimeout(done, 60000)); });`;
    for (const signal of ["SIGINT", "SIGTERM"]) {
      const child = spawn("node", ["--input-type=module", "-e", script], {
        stdio: ["ignore", "pipe", "inherit"],
      });
      await new Promise((started) => child.stdout.once("data", started));
      expect(leftIn(dir)).toHaveLength(1);
      child.kill(signal);
      await new Promise((ended) => child.once("exit", ended));
      expect(leftIn(dir)).toEqual([]);
    }
  });
});
