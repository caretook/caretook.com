import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { holdsBuild, layIn, mismatch } from "./tryShell.mjs";

describe("the try's shell takes the web part that started", () => {
  const made = [];
  afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));
  const app = (files) => {
    const dir = mkdtempSync(join(tmpdir(), "try-shell-"));
    made.push(dir);
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    return dir;
  };

  it("in place of its own, and refuses a placeholder left outside it", () => {
    const started = app({ "public/index.html": "real", "public/assets/new.js": "real" });
    const shell = app({ App: "binary", "public/index.html": "placeholder.invalid", "public/old.js": "old" });
    layIn({ started, shell });
    expect(readdirSync(join(shell, "public"), { recursive: true }).sort()).toEqual([
      "assets",
      join("assets", "new.js"),
      "index.html",
    ]);
    expect(readFileSync(join(shell, "public/index.html"), "utf8")).toBe("real");
    const held = app({ "config.json": "https://placeholder.invalid", "public/index.html": "" });
    expect(() => layIn({ started, shell: held })).toThrow(/left in config\.json/);
  });

  it("only when it is this web build, whole, beside Capacitor's own files", () => {
    const client = app({ "index.html": "new", "assets/new.js": "new" });
    const holds = (files) => holdsBuild({ app: app(files), client });
    const whole = { "public/index.html": "new", "public/assets/new.js": "new", "public/cordova.js": "" };
    expect(holds(whole)).toBe(true);
    expect(holds({ ...whole, "public/index.html": "old" })).toBe(false);
    expect(holds({ ...whole, "public/assets/old.js": "old" })).toBe(false);
    expect(holds({ "public/index.html": "new" })).toBe(false);
  });

  it("only from a clean checkout of the shell's own commit", () => {
    const commit = "a".repeat(40);
    expect(mismatch({ commit, head: commit, changes: "" })).toBeNull();
    expect(mismatch({ commit, head: "b".repeat(40), changes: "" })).toMatch(/check that commit out/);
    expect(mismatch({ commit, head: commit, changes: " M a.ts" })).toMatch(/has changes/);
    expect(mismatch({ commit: "", head: commit, changes: "" })).toMatch(/names no commit/);
  });
});
