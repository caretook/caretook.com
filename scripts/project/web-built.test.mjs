// web-built.sh, the built-app service's build and serve, in a throwaway repo with a
// fake pnpm (it writes a build where WEB_BUILD_DIR says) and a fake node (it prints
// the server build it was given): nothing here builds or serves the app.
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const HERE = new URL(".", import.meta.url).pathname;
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: "pipe" }).trim();

const FAKE_PNPM = `#!/usr/bin/env bash
echo "build $WEB_BUILD_DIR $VITE_POWERSYNC_URL" >> "$FAKE_LOG"
rm -rf "$WEB_BUILD_DIR" && mkdir -p "$WEB_BUILD_DIR/server" && echo "$(git rev-parse HEAD)" > "$WEB_BUILD_DIR/server/index.js"
`;
const FAKE_NODE = `#!/usr/bin/env bash
echo "serve \${@: -1} $APP_URL" >> "$FAKE_LOG"
`;

let root, repo, log, env;
const run = (mode) => {
  rmSync(log, { force: true });
  const r = spawnSync("bash", [join(repo, "scripts/project/web-built.sh"), mode], {
    cwd: repo,
    encoding: "utf8",
    env,
  });
  if (r.status !== 0) throw new Error(`web-built.sh ${mode} failed:\n${r.stdout}\n${r.stderr}`);
  return readFileSync(log, "utf8").trim().split("\n");
};
const commit = (text) => {
  writeFileSync(join(repo, "app.txt"), text);
  git(repo, "add", ".");
  git(repo, "commit", "-q", "-m", `chore: ${text}`);
  return git(repo, "rev-parse", "HEAD");
};
const builtFrom = (slot) =>
  readFileSync(join(repo, `apps/web/build/web-built-${slot}/server/index.js`), "utf8").trim();

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "web-built-test-"));
  repo = join(root, "repo");
  log = join(root, "calls.log");
  const bin = join(root, "bin");
  mkdirSync(bin);
  for (const [name, body] of [
    ["pnpm", FAKE_PNPM],
    ["node", FAKE_NODE],
  ]) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    FAKE_LOG: log,
    PORT: "6990",
    APP_URL: "https://phone.example.test:8444",
  };
  execFileSync("git", ["init", "-q", "-b", "dev", repo]);
  for (const [k, v] of [
    ["user.email", "test@example.com"],
    ["user.name", "Test"],
    ["commit.gpgsign", "false"],
  ])
    git(repo, "config", k, v);
  mkdirSync(join(repo, "scripts/project"), { recursive: true });
  mkdirSync(join(repo, "apps/web"), { recursive: true });
  copyFileSync(join(HERE, "web-built.sh"), join(repo, "scripts/project/web-built.sh"));
  writeFileSync(join(repo, ".gitignore"), "apps/web/build/\n");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("web-built.sh", () => {
  it("builds a landing's code beside the served build, and the restart serves it unbuilt", () => {
    const first = commit("one");
    expect(run("serve")).toEqual([
      "build build/web-built-a https://phone.example.test:8443",
      "serve build/web-built-a/server/index.js https://phone.example.test:8444",
    ]);

    // The landing's preflight: the served slot keeps the code it serves.
    const second = commit("two");
    expect(run("build")).toEqual(["build build/web-built-b https://phone.example.test:8443"]);
    expect(builtFrom("a")).toBe(first);

    // The restart after it serves the new build without building again.
    expect(run("serve")).toEqual(["serve build/web-built-b/server/index.js https://phone.example.test:8444"]);
    expect(builtFrom("b")).toBe(second);
  });
});
