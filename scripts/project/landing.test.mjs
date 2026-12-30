// Caretook's part of the landing reports (landing.mjs, the config's landing hook).
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { notes, resetCommand, tryLines } from "./landing.mjs";

const SCRIPT = new URL("./landing.mjs", import.meta.url).pathname;

describe("the landing hook", () => {
  it("is the config's landing hook", () => {
    const risa = JSON.parse(readFileSync(new URL("../../risa.json", import.meta.url), "utf8"));
    expect(risa.hooks.landing).toBe("node scripts/project/landing.mjs");
  });

  it("says how to try it: the sign-in, and with a main checkout how to run it there", () => {
    expect(tryLines()).toEqual([expect.stringContaining("`member@example.com` (owner, two groups)")]);
    const [run, signIn] = tryLines("/m");
    expect(run).toContain("Run `pnpm dev` in /m");
    expect(run).toContain("http://localhost:5173");
    expect(signIn).toBe(tryLines()[0]);
  });

  it("names what the main checkout needs after a migration, seed or sync config change", () => {
    expect(notes(["apps/web/a.ts", "package.json"])).toEqual([]);
    expect(notes(["packages/data/src/db/migrations/0001.sql"])).toEqual([
      expect.stringContaining("run `pnpm datastore:migrate`"),
    ]);
    expect(notes(["packages/data/src/db/seeds/a.ts", "powersync/sync-config.yaml"])).toEqual([
      expect.stringContaining("run `pnpm datastore:reset`"),
      expect.stringContaining("`docker compose restart powersync`"),
    ]);
  });

  it("has every web service migrate the main checkout's database before a landing restarts it, and stop there if that fails", () => {
    const { services } = JSON.parse(readFileSync(new URL("../../risa.json", import.meta.url), "utf8"));
    for (const [name, { preflight }] of Object.entries(services)) {
      const stubs = 'pnpm() { echo "$*"; return 7; }; bash() { echo "bash $*"; };';
      const run = spawnSync("bash", ["-c", `${stubs} ${preflight}`], { encoding: "utf8" });
      expect({ status: run.status, ran: run.stdout }, name).toEqual({
        status: 7,
        ran: "datastore:migrate\n",
      });
    }
  });

  it("reads the changed files on stdin and prints a line per note", () => {
    const run = (...args) =>
      execFileSync("node", [SCRIPT, ...args], { encoding: "utf8", input: "powersync/x\n" });
    expect(run("notes")).toBe(`${notes(["powersync/x"])[0]}\n`);
    expect(run("try", "/m")).toBe(`${tryLines("/m").join("\n")}\n`);
  });
});

describe("the landing hook's reset command", () => {
  it("is the config's commands.datastoreReset", () => {
    const risa = JSON.parse(readFileSync(new URL("../../risa.json", import.meta.url), "utf8"));
    expect(resetCommand()).toBe(risa.commands.datastoreReset);
    expect(notes(["packages/data/src/db/seeds/a.ts"], "make reset")[0]).toContain("run `make reset` in");
  });
});
