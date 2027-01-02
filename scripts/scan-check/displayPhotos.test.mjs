import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { photoLeaks } from "./checkLeak.mjs";
import {
  DISPLAY_PHOTOS_FOLDER,
  keepPhoto,
  keepRecordingPhoto,
  keepSheet,
  photoNames,
} from "./recordingsDir.mjs";

// Made-up bytes stand for a photo: nothing here is a picture of anything.
const NAME = "0f8fad5b-d9cb-469f-a165-70867728950e";
const made = [];
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "display-photos-"));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const repo = () => {
  const dir = temp();
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test");
  writeFileSync(join(dir, "first.txt"), "first\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "chore: first");
  return dir;
};

describe("the display try's kept photos", () => {
  it("are kept byte for byte, for their owner only, under a photo's name alone", () => {
    const dir = temp();
    const from = join(temp(), "from");
    writeFileSync(from, Buffer.from([1, 2, 3, 255]));
    expect(photoNames(dir)).toEqual([]);
    keepPhoto(dir, `${NAME}.jpg`, from);
    keepPhoto(dir, `${NAME}.json`, from);
    keepPhoto(dir, `${NAME}.original.jpg`, from);
    expect(photoNames(dir)).toEqual([`${NAME}.jpg`, `${NAME}.json`, `${NAME}.original.jpg`]);
    const kept = join(dir, DISPLAY_PHOTOS_FOLDER, `${NAME}.jpg`);
    expect([...readFileSync(kept)]).toEqual([1, 2, 3, 255]);
    expect(statSync(kept).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, DISPLAY_PHOTOS_FOLDER)).mode & 0o777).toBe(0o700);
    expect(() => keepPhoto(dir, "../out.jpg", from)).toThrow();
    expect(() => keepPhoto(dir, "notes.txt", from)).toThrow();
  });

  it("are refused in a commit and in a range, whatever name they go by; another file is not", () => {
    const dir = temp();
    const from = join(temp(), "from");
    writeFileSync(from, Buffer.from([9, 8, 7, 6, 5]));
    keepPhoto(dir, `${NAME}.jpg`, from);
    const work = repo();
    expect(photoLeaks(work, ["--staged"], dir)).toEqual([]);
    mkdirSync(join(work, "docs"));
    writeFileSync(join(work, "docs", "figure.bin"), Buffer.from([9, 8, 7, 6, 5]));
    writeFileSync(join(work, "other.bin"), Buffer.from([9, 8, 7, 6]));
    git(work, "add", ".");
    expect(photoLeaks(work, ["--staged"], dir)).toEqual(["docs/figure.bin"]);
    expect(photoLeaks(work, ["--message", "x"], dir)).toEqual([]);
    git(work, "commit", "-q", "--no-verify", "-m", "chore: second");
    expect(photoLeaks(work, ["--range", "HEAD~1..HEAD"], dir)).toEqual(["docs/figure.bin"]);
    // A Mac with no kept photos has nothing to compare.
    expect(photoLeaks(work, ["--range", "HEAD~1..HEAD"], temp())).toEqual([]);
  });

  it("a filled sheet's photo is refused as a kept photo is", () => {
    const dir = temp();
    const from = join(temp(), "from");
    writeFileSync(from, Buffer.from([6, 1, 6, 1]));
    keepSheet(dir, `${NAME}.jpg`, from);
    expect(() => keepSheet(dir, "../out.jpg", from)).toThrow();
    const work = repo();
    writeFileSync(join(work, "picture.bin"), Buffer.from([6, 1, 6, 1]));
    git(work, "add", ".");
    expect(photoLeaks(work, ["--staged"], dir)).toEqual(["picture.bin"]);
  });

  it("a recording's photo is refused as a kept photo is", () => {
    const dir = temp();
    const from = join(temp(), "from");
    writeFileSync(from, Buffer.from([7, 3, 7, 3]));
    keepRecordingPhoto(dir, `${NAME}-1.jpg`, from);
    expect(() => keepRecordingPhoto(dir, `${NAME}.jpg`, from)).toThrow();
    const work = repo();
    writeFileSync(join(work, "picture.bin"), Buffer.from([7, 3, 7, 3]));
    git(work, "add", ".");
    expect(photoLeaks(work, ["--staged"], dir)).toEqual(["picture.bin"]);
  });

  it("a gathered set's picture is refused as a kept photo is", () => {
    const dir = temp();
    mkdirSync(join(dir, "display-sets", "tuning"), { recursive: true });
    writeFileSync(join(dir, "display-sets", "tuning", "any-name.PNG"), Buffer.from([4, 4, 4, 1]));
    const work = repo();
    writeFileSync(join(work, "picture.bin"), Buffer.from([4, 4, 4, 1]));
    writeFileSync(join(work, "other.bin"), Buffer.from([4, 4, 4, 2]));
    git(work, "add", ".");
    expect(photoLeaks(work, ["--staged"], dir)).toEqual(["picture.bin"]);
  });
});
