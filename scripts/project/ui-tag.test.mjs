import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { main, planTag } from "./ui-tag.mjs";

const ROOT = join(fileURLToPath(import.meta.url), "../../..");

describe("planTag", () => {
  it("tags a new version on a released commit", () => {
    expect(planTag({ version: "0.1.0", onMain: true, tagExists: false })).toEqual({
      ok: true,
      tag: "ui-v0.1.0",
    });
  });

  it("refuses off origin/main, and a version already tagged", () => {
    expect(planTag({ version: "0.1.0", onMain: false, tagExists: false })).toMatchObject({ ok: false });
    expect(planTag({ version: "0.1.0", onMain: true, tagExists: true })).toMatchObject({ ok: false });
  });
});

// A repo with a local bare `origin` (no network): its `main`, and a branch off it.
const dirs = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.test", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "ui-tag-"));
  dirs.push(dir);
  const origin = join(dir, "origin.git");
  const work = join(dir, "work");
  git(dir, "init", "--quiet", "--bare", "-b", "main", origin);
  git(dir, "init", "--quiet", "-b", "main", work);
  mkdirSync(join(work, "packages/ui"), { recursive: true });
  writeFileSync(
    join(work, "packages/ui/package.json"),
    JSON.stringify({ name: "@caretook/ui", version: "0.1.0" }),
  );
  git(work, "add", "-A");
  git(work, "commit", "--quiet", "-m", "kit");
  git(work, "remote", "add", "origin", origin);
  git(work, "push", "--quiet", "origin", "main");
  return { work, origin };
}

describe("pnpm ui:tag", () => {
  it("on main, a dry run says what it would tag and tags nothing; --push tags and pushes", () => {
    const { work, origin } = repo();
    const said = [];
    expect(main([], work, (line) => said.push(line))).toBe(0);
    expect(said.join("\n")).toContain("ui-v0.1.0");
    expect(git(work, "tag", "--list")).toBe("");
    expect(main(["--push"], work, () => {})).toBe(0);
    expect(git(origin, "tag", "--list")).toBe("ui-v0.1.0");
  });

  it("refuses a commit not on origin/main, and a version already tagged", () => {
    const { work } = repo();
    git(work, "checkout", "--quiet", "-b", "dev");
    git(work, "commit", "--quiet", "--allow-empty", "-m", "unreleased");
    expect(main(["--push"], work, () => {})).toBe(1);
    git(work, "checkout", "--quiet", "main");
    expect(main(["--push"], work, () => {})).toBe(0);
    expect(main(["--push"], work, () => {})).toBe(1);
  });
});

describe("pnpm ui:tag with origin out of reach", () => {
  it("refuses, naming git's error, rather than tag on what it last fetched", () => {
    const { work } = repo();
    git(work, "remote", "set-url", "origin", join(work, "..", "gone.git"));
    const said = [];
    expect(main(["--push"], work, (line) => said.push(line))).toBe(1);
    expect(said.join("\n")).toMatch(/refused: git fetch origin main failed: .+/);
    expect(git(work, "tag", "--list")).toBe("");
  });
});

describe("the kit's package", () => {
  it("packs with every export it names", () => {
    const out = mkdtempSync(join(tmpdir(), "ui-pack-"));
    dirs.push(out);
    execFileSync("pnpm", ["pack", "--pack-destination", out], {
      cwd: join(ROOT, "packages/ui"),
      stdio: ["ignore", "pipe", "pipe"],
    });
    const [tarball] = readdirSync(out).filter((f) => f.endsWith(".tgz"));
    const files = new Set(
      execFileSync("tar", ["-tzf", join(out, tarball)], { encoding: "utf8" })
        .split("\n")
        .filter(Boolean)
        .map((f) => f.replace(/^package\//, "")),
    );
    const manifest = JSON.parse(
      execFileSync("tar", ["-xzOf", join(out, tarball), "package/package.json"], { encoding: "utf8" }),
    );
    for (const [entry, target] of Object.entries(manifest.exports)) {
      const path = target.replace(/^\.\//, "");
      if (path.includes("*")) {
        const [dir] = path.split("*");
        expect(
          [...files].some((f) => f.startsWith(dir)),
          `${entry} → ${target}`,
        ).toBe(true);
      } else expect(files.has(path), `${entry} → ${target}`).toBe(true);
    }
  });
});
