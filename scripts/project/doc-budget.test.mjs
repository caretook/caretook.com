// The doc budget guard (doc-budget.mjs): measuring, warn mode and land mode,
// against a throwaway git repo.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { breachLine, budgetFor, docSizes, isLandExempt, longStatuses, measure, run } from "./doc-budget.mjs";

const KB = 1024;
let repo;
const g = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" });
const put = (p, bytes) => {
  mkdirSync(dirname(join(repo, p)), { recursive: true });
  writeFileSync(join(repo, p), "x".repeat(bytes));
};
const cli = (...argv) => {
  const out = [],
    err = [];
  const code = run([...argv, "--repo", repo], { out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join("\n"), err: err.join("\n") };
};
const commit = (m) => {
  g("add", "-A");
  g("commit", "-q", "-m", m);
};

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "doc-budget-"));
  g("init", "-q", "-b", "dev");
  g("config", "user.email", "t@example.com");
  g("config", "user.name", "t");
  put("docs/domain/small.md", 5 * KB);
  put("docs/domain/big.md", 12 * KB); // over 10 KB, unchanged
  put("docs/domain/shrinks.md", 14 * KB);
  put("docs/domain/grows.md", 11 * KB);
  put("AGENTS.md", 7 * KB);
  commit("base");
  g("branch", "base");
  put("docs/domain/shrinks.md", 12 * KB);
  put("docs/domain/grows.md", 11 * KB + 1);
  put("docs/agents/new.md", 14 * KB);
  commit("change");
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

describe("budgets", () => {
  it("takes the folder budget for a new file", () => {
    expect(budgetFor("docs/agents/new.md")).toBe(15 * KB);
    expect(budgetFor("docs/domain/x.md")).toBe(10 * KB);
    expect(budgetFor("docs/domain/sub/x.md")).toBeNull();
    expect(budgetFor("README.md")).toBeNull();
  });
  it("measures a file a budget names by its path, outside docs/", () => {
    const sizes = docSizes(repo);
    expect(sizes["AGENTS.md"]).toBe(7 * KB);
    expect(docSizes(repo, "HEAD")["AGENTS.md"]).toBe(7 * KB);
  });
  it("a new doc in docs/agents/ gets 15 KB", () => {
    const [r] = measure({ "docs/agents/n.md": 15 * KB }, {});
    expect(r).toMatchObject({ budget: 15 * KB, status: "within" });
    expect(measure({ "docs/agents/n.md": 15 * KB + 1 }, {})[0].status).toBe("grown");
  });
  it("classifies within, over and grown", () => {
    const r = measure(
      { "docs/domain/a.md": 5 * KB, "docs/domain/b.md": 12 * KB, "docs/domain/c.md": 13 * KB },
      {
        "docs/domain/a.md": 5 * KB,
        "docs/domain/b.md": 12 * KB,
        "docs/domain/c.md": 12 * KB,
      },
    );
    expect(r.map((x) => x.status)).toEqual(["within", "over", "grown"]);
  });
});

describe("modes", () => {
  it("warn exits 0 with docs over budget that didn't grow since the base, and lists them", () => {
    const r = cli("warn");
    expect(r.code).toBe(0);
    expect(r.out).toContain("docs/domain/big.md");
    expect(r.out).not.toContain("small.md");
  });
  // Warn mode applies the land rule against the merge base with dev, so `pnpm check` fails
  // before the commit a landing would refuse.
  describe("warn against the merge base with dev", () => {
    beforeAll(() => {
      g("checkout", "-q", "-b", "w", "dev");
      put("docs/domain/grows.md", 11 * KB + 2);
    });
    afterAll(() => {
      g("checkout", "-q", "--", ".");
      g("checkout", "-q", "dev");
    });
    const warn = (argv, budgets) => {
      const err = [];
      const code = run(["warn", ...argv, "--repo", repo], {
        out: () => {},
        err: (s) => err.push(s),
        ...(budgets ? { budgets } : {}),
      });
      return { code, err: err.join("\n") };
    };
    it("fails for a doc over budget that grew since the base and names it", () => {
      const r = warn([]);
      expect(r.code).toBe(1);
      expect(r.err).toContain("docs/domain/grows.md");
      expect(r.err).toContain("base 11265 B");
      expect(r.err).not.toContain("big.md");
    });
    it("counts a new doc not yet added, and none git ignores, which can't land", () => {
      put("docs/agents/mine.md", 16 * KB);
      put("docs/agents/kept.md", 16 * KB);
      writeFileSync(join(repo, ".git/info/exclude"), "docs/agents/kept.md\n");
      const { err } = warn([]);
      rmSync(join(repo, "docs/agents/mine.md"));
      rmSync(join(repo, "docs/agents/kept.md"));
      expect(err).toContain("docs/agents/mine.md");
      expect(err).not.toContain("kept.md");
    });
    it("passes for a land-exempt doc that grew", () => {
      const budgets = [
        { pattern: "docs/domain/grows.md", bytes: 10 * KB, landExempt: true },
        { pattern: "docs/domain/*.md", bytes: 10 * KB },
      ];
      expect(warn([], budgets).code).toBe(0);
    });
    it("passes when the base can't be found", () => {
      expect(warn(["--base", "nope"]).code).toBe(0);
    });
  });
  it("warn exits 0 even outside a repo", () => {
    const r = run(["warn", "--repo", tmpdir(), "--head", "nope"], { out: () => {}, err: () => {} });
    expect(r).toBe(0);
  });
  it("land passes for an over-budget doc that is unchanged or shrank", () => {
    g("checkout", "-q", "-b", "ok", "base");
    put("docs/domain/shrinks.md", 12 * KB);
    commit("shrink only");
    const r = cli("land", "base", "--head", "ok");
    expect(r.code).toBe(0);
    g("checkout", "-q", "dev");
  });
  it("land fails for a grown over-budget doc and names it", () => {
    const r = cli("land", "base", "--head", "dev");
    expect(r.code).toBe(1);
    expect(r.err).toContain("docs/domain/grows.md");
    expect(r.err).toContain("budget 10240 B");
    expect(r.err).toContain("base 11264 B");
    expect(r.err).not.toContain("big.md");
    expect(r.err).not.toContain("shrinks.md");
  });

  // A refusal names the bytes to trim: down to the budget, or to the base size when the doc
  // was already over at the base (a landing takes a doc over budget that didn't grow).
  it("a breach names the bytes to trim, to the budget or to the base size", () => {
    expect(breachLine({ path: "d.md", size: 10279, budget: 10240, base: 10100 })).toContain(
      "trim 39 B (to 10240 B, its budget)",
    );
    expect(breachLine({ path: "d.md", size: 10279, budget: 10240, base: null })).toContain(
      "trim 39 B (to 10240 B, its budget)",
    );
    expect(breachLine({ path: "d.md", size: 11300, budget: 10240, base: 11264 })).toContain(
      "trim 36 B (to 11264 B, its size at the base)",
    );
    expect(cli("land", "base", "--head", "dev").err).toContain("trim 1 B (to 11264 B, its size at the base)");
  });
});

describe("land exemptions", () => {
  it("no configured doc is exempt; a custom entry can be", () => {
    expect(isLandExempt("AGENTS.md")).toBe(false);
    expect(isLandExempt("docs/loops.md")).toBe(false);
    expect(isLandExempt("docs/domain/timeline.md")).toBe(false);
    expect(isLandExempt("docs/agents/loop.md")).toBe(false);
    const budgets = [{ pattern: "docs/x.md", bytes: 10, landExempt: true }];
    expect(isLandExempt("docs/x.md", budgets)).toBe(true);
    expect(budgetFor("docs/x.md", budgets)).toBe(10);
  });
});

describe("plan status warnings", () => {
  const write = (dir, p, text) => {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), text);
  };
  const status = (bytes) => `# Plan\n\n## Status\n\n${"x".repeat(bytes)}\n\n## Slice 1: a\n`;
  it("warns for a long _Status_ in the plans folder risa.json names, not a short one", () => {
    const dir = mkdtempSync(join(tmpdir(), "doc-budget-status-"));
    try {
      // The hint names the tool's command as this repo's config calls it.
      write(
        dir,
        "risa.json",
        JSON.stringify({ tool: { prd: "risa", backlog: "risa backlog" }, paths: { plans: "store" } }),
      );
      write(dir, "store/long-plan.md", status(7 * KB));
      write(dir, "store/short-plan.md", status(5 * KB));
      write(dir, "store/long-prd.md", status(9 * KB));
      write(dir, "plans/other-plan.md", status(9 * KB));
      expect(longStatuses(dir).map((r) => r.topic)).toEqual(["long"]);
      const out = [];
      expect(run(["warn", "--repo", dir], { out: (s) => out.push(s), err: () => {} })).toBe(0);
      expect(out.join("\n")).toContain("store/long-plan.md's _Status_ is 7.0 KB, over 6.0 KB");
      expect(out.join("\n")).toContain("risa status-trim long");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("says nothing without a plans folder", () => {
    const dir = mkdtempSync(join(tmpdir(), "doc-budget-status-"));
    try {
      expect(longStatuses(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Exit 1 is a breach and only that (land.sh refuses with "grows a doc"): a budgets
// file that doesn't load is exit 2 in land mode and a skipped warning in warn mode.
describe("a budgets file that doesn't load", () => {
  let dir;
  beforeAll(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "doc-budget-broken-")));
    for (const f of ["doc-budget.mjs", "risa.mjs", "status-trim.mjs"])
      copyFileSync(new URL(`./${f}`, import.meta.url), join(dir, f));
    writeFileSync(join(dir, "doc-budget.config.mjs"), 'throw new Error("a broken budgets file");\n');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const cli = (...argv) =>
    spawnSync("node", [join(dir, "doc-budget.mjs"), ...argv, "--repo", dir], { encoding: "utf8" });

  it("exits 2 in land mode, never 1", () => {
    const r = cli("land", "HEAD");
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("doc budget: can't measure (the budgets didn't load: a broken budgets file)");
  });

  it("skips in warn mode and exits 0", () => {
    const r = cli("warn");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("doc budget: skipped (the budgets didn't load: a broken budgets file)");
  });
});
