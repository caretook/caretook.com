// The doc budget guard: keeps AGENTS.md and docs/ small (budgets in
// doc-budget.config.mjs).
//
//   node scripts/project/doc-budget.mjs [warn] [--base <ref>] [--head <ref>] [--repo <dir>]
//       Lists the docs over budget with their sizes. Then, for each plan in
//       the checkout's plans folder (a PRD worktree's copy of its topic's
//       plan), warns when its _Status_ passes 6 KB (trim it: the tool's
//       `status-trim`). Exits 1 only when a doc breaches land mode's rule
//       against the merge base with <base> (default `dev`, else `origin/dev`),
//       naming each as land mode does, so `pnpm check` fails before a commit
//       a landing would refuse. Everything else exits 0: a doc over budget
//       that didn't grow, the _Status_ warnings, a failure to measure, a base
//       it can't find.
//   node scripts/project/doc-budget.mjs land <base> [--head <ref>] [--repo <dir>]
//       Exits 1 if any doc is over budget AND bigger than at <base>, naming
//       each with its size, budget, base size and the bytes to trim; 2 when it can't measure. --head measures that ref
//       instead of the working tree (land.sh passes the branch being landed).
//       Exit 1 is a breach and only that: any other failure (the budgets file
//       that doesn't load, an uncaught error) exits 2.
//
// A doc over budget that didn't grow (or shrank) never blocks anything.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { readRisa, toolCommand } from "./risa.mjs";
import { STATUS_WARN_BYTES, statusBytes } from "./status-trim.mjs";

// The budgets, loaded here so a file that doesn't load is this command's own error (exit 2 in land
// mode, a skipped warning in warn mode), never Node's exit 1, which land.sh reads as a breach.
/** @type {{ pattern: string, bytes: number, landExempt?: boolean }[]} */
let BUDGETS = [];
/** @type {unknown} */
let budgetsError = null;
try {
  ({ BUDGETS } = await import("./doc-budget.config.mjs"));
} catch (e) {
  budgetsError = e;
}
const firstLine = (/** @type {unknown} */ e) => (e instanceof Error ? e.message : String(e)).split("\n")[0];

/** The budget in bytes for a repo-relative path, or null if it has none. */
export function budgetFor(path, budgets = BUDGETS) {
  return entryFor(path, budgets)?.bytes ?? null;
}

/** Whether a path's budget only warns and never blocks a landing. */
export function isLandExempt(path, budgets = BUDGETS) {
  return entryFor(path, budgets)?.landExempt === true;
}

function entryFor(path, budgets) {
  for (const entry of budgets) {
    const { pattern } = entry;
    if (pattern.endsWith("/*.md")) {
      const dir = pattern.slice(0, -4);
      if (path.startsWith(dir) && path.endsWith(".md") && !path.slice(dir.length).includes("/")) return entry;
    } else if (pattern === path) return entry;
  }
  return null;
}

/**
 * Pure: measure `sizes` ({ path: bytes }) against budgets and `baseSizes`
 * ({ path: bytes }, missing = new file). Only budgeted paths are returned, as
 * { path, size, budget, base, status } with status within | over | grown.
 */
export function measure(sizes, baseSizes = {}, budgets = BUDGETS) {
  const out = [];
  for (const path of Object.keys(sizes).sort()) {
    const budget = budgetFor(path, budgets);
    if (budget === null) continue;
    const size = sizes[path];
    const base = path in baseSizes ? baseSizes[path] : null;
    const status = size <= budget ? "within" : size > (base ?? 0) ? "grown" : "over";
    out.push({ path, size, budget, base, status });
  }
  return out;
}

const git = (repo, ...args) =>
  execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

// What is measured: docs/ and each file a budget names by its exact path (AGENTS.md, the
// core's generic role docs until the move).
const exactPaths = () => BUDGETS.map((e) => e.pattern).filter((p) => !p.endsWith("/*.md"));
const isDoc = (p) => p.startsWith("docs/") || exactPaths().includes(p);

/** { path: bytes } for the docs in the working tree, or at `ref`. */
export function docSizes(repo, ref = null) {
  const sizes = {};
  if (ref) {
    for (const p of git(repo, "ls-tree", "-r", "--name-only", ref).split("\n")) {
      if (p && isDoc(p) && budgetFor(p) !== null)
        sizes[p] = Number(git(repo, "cat-file", "-s", `${ref}:${p}`));
    }
    return sizes;
  }
  const walk = (rel) => {
    for (const name of readdirSync(join(repo, rel))) {
      const p = rel ? `${rel}/${name}` : name;
      if (statSync(join(repo, p)).isDirectory()) walk(p);
      else if (budgetFor(p) !== null) sizes[p] = statSync(join(repo, p)).size;
    }
  };
  for (const p of exactPaths().filter((p) => !p.startsWith("docs/"))) {
    try {
      sizes[p] = statSync(join(repo, p)).size;
    } catch {
      /* absent */
    }
  }
  try {
    walk("docs");
  } catch {
    /* no docs/ */
  }
  return sizes;
}

// A running topic's plan is a copy in its worktree's plans folder (risa.json's
// paths.plans), written there from the planning store; a done topic's isn't.
const PLAN_FILE = /^(.+)-plan\.md$/;

/**
 * The plans in the checkout's plans folder whose _Status_ is over `limit` bytes,
 * as { topic, path, size }: the running topic's copy in its worktree, none in a
 * checkout without one.
 */
export function longStatuses(repo, limit = STATUS_WARN_BYTES) {
  const dir = readRisa(repo)?.paths?.plans ?? "plans";
  if (!existsSync(join(repo, dir))) return [];
  const out = [];
  for (const name of readdirSync(join(repo, dir)).sort()) {
    const topic = PLAN_FILE.exec(name)?.[1];
    if (!topic) continue;
    const size = statusBytes(readFileSync(join(repo, dir, name), "utf8"));
    if (size > limit) out.push({ topic, path: `${dir}/${name}`, size });
  }
  return out;
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const line = (r) =>
  `  ${r.path}: ${r.size} B (${kb(r.size)}), budget ${r.budget} B (${kb(r.budget)}), ` +
  `${r.base === null ? "new file" : `base ${r.base} B`}`;

/**
 * A breach's line: the doc, its size, budget and base size, then the bytes to trim for
 * a landing to take it. A landing refuses a doc over its budget and bigger than at the
 * base, so the doc must come down to its budget or its base size, whichever is larger.
 */
export function breachLine(r) {
  const to = Math.max(r.budget, r.base ?? 0);
  return `${line(r)}; trim ${r.size - to} B (to ${to} B, ${to === r.budget ? "its budget" : "its size at the base"})`;
}

/** The merge base of `head` (the working tree's HEAD when null) with the first of `bases` that has one. */
function mergeBase(repo, head, bases) {
  for (const b of bases) {
    try {
      return git(repo, "merge-base", b, head ?? "HEAD").trim();
    } catch {
      /* no such ref, or no common history */
    }
  }
  return null;
}

/** The docs land mode refuses: over budget, not land-exempt, bigger than at the base. */
const breaches = (sizes, baseSizes, budgets) =>
  measure(sizes, baseSizes, budgets).filter((r) => r.status === "grown" && !isLandExempt(r.path, budgets));

/**
 * Runs the CLI; returns the exit code and writes to out/err. `budgets` replaces the configured
 * ones when measuring and for land exemptions (tests).
 */
export function run(argv, { out = console.log, err = console.error, budgets = BUDGETS } = {}) {
  const args = [...argv];
  const mode = args[0] && !args[0].startsWith("--") ? args.shift() : "warn";
  const opt = (name) => {
    const i = args.indexOf(name);
    return i < 0 ? null : args.splice(i, 2)[1];
  };
  const repo = opt("--repo") ?? process.cwd();
  const head = opt("--head");
  const baseOpt = opt("--base");
  if (budgetsError && mode === "warn") {
    out(`doc budget: skipped (the budgets didn't load: ${firstLine(budgetsError)})`);
    return 0;
  }
  if (budgetsError) {
    err(`doc budget: can't measure (the budgets didn't load: ${firstLine(budgetsError)})`);
    return 2;
  }
  if (mode === "warn") {
    let code = 0;
    let sizes = null;
    try {
      sizes = docSizes(repo, head);
      const over = measure(sizes, {}, budgets).filter((r) => r.status !== "within");
      if (over.length) {
        out(`doc budget: ${over.length} doc(s) over budget (a warning; a landing may not grow them):`);
        for (const r of over) out(line(r).replace(/, (base|new file).*$/, ""));
      } else out("doc budget: all docs within budget");
    } catch (e) {
      out(`doc budget: skipped (${firstLine(e)})`);
    }
    // The land rule against the merge base: what a landing would refuse fails here, before a commit.
    if (sizes) {
      const base = mergeBase(repo, head, baseOpt ? [baseOpt] : ["dev", "origin/dev"]);
      if (!base) out(`doc budget: no merge base with ${baseOpt ?? "dev"}, so no landing check`);
      else {
        try {
          const grown = breaches(sizes, docSizes(repo, base), budgets);
          if (grown.length) {
            err(
              `doc budget: ${grown.length} doc(s) over budget and bigger than at the merge base; a landing refuses them, trim them first:`,
            );
            for (const r of grown) err(breachLine(r));
            code = 1;
          }
        } catch (e) {
          out(`doc budget: no landing check (${firstLine(e)})`);
        }
      }
    }
    try {
      for (const r of head ? [] : longStatuses(repo))
        out(
          `plan status: ${r.path}'s _Status_ is ${kb(r.size)}, over ${kb(STATUS_WARN_BYTES)} (a warning): ${toolCommand(repo, "prd")} status-trim ${r.topic}`,
        );
    } catch (e) {
      out(`plan status: skipped (${e.message.split("\n")[0]})`);
    }
    return code;
  }
  if (mode === "land") {
    const base = args.shift();
    if (!base) {
      err("usage: doc-budget.mjs land <base> [--head <ref>] [--repo <dir>]");
      return 2;
    }
    // Exit 1 means a breach and only that: a budget that can't measure exits 2.
    let grown;
    try {
      grown = breaches(docSizes(repo, head), docSizes(repo, base), budgets);
    } catch (e) {
      err(`doc budget: can't measure (${e instanceof Error ? e.message.split("\n")[0] : e})`);
      return 2;
    }
    if (!grown.length) return 0;
    err(`doc budget: this landing grows ${grown.length} doc(s) that are over budget; trim them first:`);
    for (const r of grown) err(breachLine(r));
    return 1;
  }
  err(`unknown mode ${mode} (warn | land <base>)`);
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let code = 2;
  try {
    code = run(process.argv.slice(2));
  } catch (e) {
    console.error(`doc budget: failed (${firstLine(e)})`);
  }
  process.exit(code);
}
