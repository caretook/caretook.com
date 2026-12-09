// The append-only registries .gitattributes merges with git's union driver: two
// branches appending to one registry (its imports and the end of its list) merge
// with no conflict and keep both, in a throwaway repo holding the real files; an
// entry one branch removes comes back when the other appends after it.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = new URL("../..", import.meta.url).pathname;
const TOOLS = "packages/api/src/connectors/tools/index.ts";

const unionPaths = () =>
  readFileSync(join(ROOT, ".gitattributes"), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.split(/\s+/).includes("merge=union"))
    .map((line) => line.split(/\s+/)[0]);

// An import after the last import, an entry before the list's closing `];`.
const appendTool = (text, names) => {
  const lines = text.split("\n");
  const lastImport = lines.findLastIndex((l) => /^(import .* from |\} from )"/.test(l));
  const close = lines.lastIndexOf("];");
  return [
    ...lines.slice(0, lastImport + 1),
    ...names.map((n) => `import { ${n} } from "./${n}";`),
    ...lines.slice(lastImport + 1, close),
    ...names.map((n) => `  ${n},`),
    ...lines.slice(close),
  ].join("\n");
};
// A namespace import and its export at the end of the file.
const appendModule = (text, names) =>
  text + names.map((n) => `\nimport * as ${n} from "./${n}";\nexport { ${n} };\n`).join("");

// How a slice appends to each union file; one with none fails below.
const APPENDERS = {
  [TOOLS]: appendTool,
  "packages/data/src/models/index.ts": appendModule,
  "packages/data/src/services/index.ts": appendModule,
};

let repo;
const g = (...a) =>
  execFileSync("git", ["-C", repo, "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
const read = (p) => readFileSync(join(repo, p), "utf8");

// Two branches off `base`, each editing `path`; merges `theirs` into `ours` and
// returns the merged file. Throws on a conflict.
const mergeEdits = (path, ours, theirs) => {
  for (const [branch, edit] of [
    ["ours", ours],
    ["theirs", theirs],
  ]) {
    g("checkout", "-q", "-B", branch, "base");
    writeFileSync(join(repo, path), edit(read(path)));
    g("commit", "-q", "-am", branch);
  }
  g("checkout", "-q", "ours");
  g("merge", "-q", "--no-edit", "theirs");
  return read(path);
};
// Each branch appends its names to `path`.
const mergeAppends = (path, ours, theirs) =>
  mergeEdits(
    path,
    (text) => APPENDERS[path](text, ours),
    (text) => APPENDERS[path](text, theirs),
  );
const count = (text, line) => text.split("\n").filter((l) => l === line).length;
// TypeScript's duplicate-identifier errors in one file (imports left unresolved).
const duplicates = (text) => {
  const file = join(repo, "check.ts");
  writeFileSync(file, text);
  const program = ts.createProgram([file], { noResolve: true, noEmit: true, types: [], noLib: true });
  return program
    .getSemanticDiagnostics()
    .filter((d) => d.code === 2300)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
};

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "registry-merge-"));
  g("init", "-q", "-b", "base");
  g("config", "user.email", "t@example.com");
  g("config", "user.name", "t");
  for (const p of [".gitattributes", ...unionPaths()]) {
    mkdirSync(dirname(join(repo, p)), { recursive: true });
    writeFileSync(join(repo, p), readFileSync(join(ROOT, p), "utf8"));
  }
  g("add", "-A");
  g("commit", "-q", "-m", "base");
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

describe(".gitattributes merge=union", () => {
  it("names only tracked files, each by its path, each with a merge test", () => {
    const paths = unionPaths();
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) {
      expect(p, `${p}: name the file, no glob`).not.toMatch(/[*?[\]]/);
      expect(existsSync(join(ROOT, p)), `${p} is missing`).toBe(true);
      expect(Object.keys(APPENDERS), `${p} has no appender here`).toContain(p);
    }
  });

  it.each(Object.keys(APPENDERS))("%s: two branches' appends merge clean and both stay", (path) => {
    const merged = mergeAppends(path, ["alphaEntry"], ["betaEntry"]);
    expect(merged).not.toMatch(/^(<{7}|={7}|>{7})/m);
    const base = readFileSync(join(ROOT, path), "utf8");
    for (const name of ["alphaEntry", "betaEntry"]) {
      const added = APPENDERS[path](base, [name])
        .split("\n")
        .filter((l) => l.includes(name));
      expect(added.length).toBeGreaterThan(1); // an import and its entry or export
      for (const line of added) expect(count(merged, line), line).toBe(1);
    }
    expect(duplicates(merged)).toEqual([]);
  });

  it("one entry appended the same way on both sides stays once", () => {
    const merged = mergeAppends(TOOLS, ["sharedTool"], ["sharedTool"]);
    expect(count(merged, `import { sharedTool } from "./sharedTool";`)).toBe(1);
    expect(count(merged, "  sharedTool,")).toBe(1);
  });

  it("one entry appended beside different ones is doubled, and its import fails typecheck", () => {
    const merged = mergeAppends(TOOLS, ["sharedTool", "alphaTool"], ["betaTool", "sharedTool"]);
    expect(count(merged, `import { sharedTool } from "./sharedTool";`)).toBe(2);
    expect(count(merged, "  sharedTool,")).toBe(2);
    // The list's own double is the connector registry test's (unique names).
    expect(duplicates(merged).filter((m) => m.includes("sharedTool")).length).toBeGreaterThan(0);
  });

  it("an entry one side removes comes back when the other appends after it", () => {
    const lines = readFileSync(join(ROOT, TOOLS), "utf8").split("\n");
    const last = lines[lines.lastIndexOf("];") - 1];
    const remove = (text) =>
      text
        .split("\n")
        .filter((l) => l !== last)
        .join("\n");
    const merged = mergeEdits(TOOLS, remove, (text) => appendTool(text, ["betaTool"]));
    expect(count(merged, "  betaTool,")).toBe(1);
    expect(count(merged, last), `${last} removed on one side`).toBe(1);
  });
});
