// @ts-check
// The ceiling: a rule whose kind is already in the code runs with a per-file ceiling, the file's
// count when the rule came in. A file reports nothing while it has no more than its ceiling, and
// every hit once it has more; a file not listed has a ceiling of 0, so new files start clean.
// Reports a disable comment covers don't count. One JSON file per rule (`path → count`) under
// scripts/eslint/ceilings/.
//
// The command rewrites a rule's ceilings from a lint run with the ceiling off:
//   node scripts/eslint/ceiling.mjs <rule> [--seed]     lowers counts, drops zeros; --seed may raise
//   node scripts/eslint/ceiling.mjs <rule> --move <from> <to>   carries a moved file's ceiling
// Tests: ceiling.test.mjs.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { repoPath } from "./role-guard.mjs";

/** @typedef {import("eslint").Rule.RuleModule} RuleModule */
/** @typedef {import("eslint").Rule.ReportDescriptor} ReportDescriptor */
/** @typedef {Record<string, number>} Ceilings */

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CEILINGS_DIR = resolve(HERE, "ceilings");

/** Set by the command: every report goes through, as if no file had a ceiling. */
export const CEILING_OFF_ENV = "CARETOOK_CEILING";

/** The JSON file holding a rule's ceilings. */
export const ceilingsFile = (/** @type {string} */ ruleName) => resolve(CEILINGS_DIR, `${ruleName}.json`);

/**
 * A rule's ceilings (`path from the repo root → count`); an empty map when it has none.
 * @param {string} ruleName the rule's name without the plugin, as `no-wall-clock`
 * @returns {Ceilings}
 */
export function loadCeilings(ruleName) {
  const file = ceilingsFile(ruleName);
  return existsSync(file) ? /** @type {Ceilings} */ (JSON.parse(readFileSync(file, "utf8"))) : {};
}

const SUFFIX =
  " ({{ ceilingCount }} here, over this file's ceiling of {{ ceilingMax }} in scripts/eslint/ceilings/{{ ceilingRule }}.json. A moved file keeps its ceiling: node scripts/eslint/ceiling.mjs {{ ceilingRule }} --move <from> <to>.)";

/** A report's start, zero-based column as in the AST. */
function reportStart(/** @type {any} */ descriptor) {
  const loc = descriptor.loc ?? descriptor.node?.loc;
  if (!loc) return { line: 1, column: 0 };
  return "start" in loc ? loc.start : loc;
}

/**
 * Whether a disable comment covers a report of `ruleId` at `pos`, as ESLint reads them: a
 * `-line` comment its own line, a `-next-line` comment the line after its end, and block
 * `eslint-disable` / `eslint-enable` comments everything after them in turn.
 * @param {any[]} directives `sourceCode.getDisableDirectives().directives`
 * @param {string} ruleId
 * @param {{ line: number; column: number }} pos
 */
export function isDisabled(directives, ruleId, pos) {
  const applies = (/** @type {any} */ d) => {
    const rules = String(d.value ?? "")
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean);
    return rules.length === 0 || rules.includes(ruleId);
  };
  const before = (/** @type {{ line: number; column: number }} */ a) =>
    a.line < pos.line || (a.line === pos.line && a.column <= pos.column);
  let blocked = false;
  for (const d of directives) {
    if (!applies(d)) continue;
    const { start, end } = d.node.loc;
    if (d.type === "disable-line" && start.line === pos.line) return true;
    if (d.type === "disable-next-line" && end.line + 1 === pos.line) return true;
  }
  const blocks = directives
    .filter((d) => (d.type === "disable" || d.type === "enable") && applies(d))
    .sort(
      (a, b) =>
        a.node.loc.start.line - b.node.loc.start.line || a.node.loc.start.column - b.node.loc.start.column,
    );
  for (const d of blocks) {
    if (!before(d.node.loc.start)) break;
    blocked = d.type === "disable";
  }
  return blocked;
}

/**
 * A rule held to per-file ceilings: its reports in a file are kept until the file's end, then
 * reported all together only when those no disable comment covers outnumber the file's ceiling.
 * Covered reports always go through (ESLint drops them, and the comment counts as used).
 * @param {RuleModule} rule
 * @param {Ceilings} ceilings path from the repo root → count
 * @returns {RuleModule}
 */
export function withCeiling(rule, ceilings) {
  const messages = Object.fromEntries(
    Object.entries(rule.meta?.messages ?? {}).map(([id, text]) => [id, text + SUFFIX]),
  );
  return {
    ...rule,
    meta: { ...rule.meta, messages },
    create(context) {
      /** @type {ReportDescriptor[]} */
      const held = [];
      const proxy = Object.create(context, {
        report: { value: (/** @type {ReportDescriptor} */ descriptor) => held.push(descriptor) },
      });
      const listeners = rule.create(proxy);
      const innerExit = listeners["Program:exit"];
      return {
        ...listeners,
        "Program:exit"(/** @type {any} */ node) {
          if (innerExit) /** @type {Function} */ (innerExit)(node);
          if (held.length === 0) return;
          const ruleId = context.id;
          const sourceCode = context.sourceCode;
          const directives =
            typeof sourceCode.getDisableDirectives === "function"
              ? sourceCode.getDisableDirectives().directives
              : [];
          const covered = held.map((d) => isDisabled(directives, ruleId, reportStart(d)));
          const count = covered.filter((c) => !c).length;
          const max = ceilings[repoPath(context.filename)] ?? 0;
          const over = process.env[CEILING_OFF_ENV] === "off" || count > max;
          const data = {
            ceilingCount: String(count),
            ceilingMax: String(max),
            ceilingRule: ruleId.slice(ruleId.indexOf("/") + 1),
          };
          held.forEach((descriptor, i) => {
            if (!over && !covered[i]) return;
            /** @type {any} */
            const d = { ...descriptor, data: { ...descriptor.data, ...data } };
            if ("message" in d && typeof d.message === "string") {
              d.message = (d.message + SUFFIX).replace(
                /\{\{\s*(\w+)\s*\}\}/g,
                (/** @type {string} */ m, /** @type {string} */ k) => (k in d.data ? String(d.data[k]) : m),
              );
            }
            context.report(d);
          });
        },
      };
    },
  };
}

/**
 * A rule's new ceilings from a run's counts (path → count, ceiling off). Counts that fell are
 * lowered and files at 0 dropped; a count above its ceiling (an unlisted file's is 0) is a raise,
 * taken only when seeding.
 * @param {Ceilings} old
 * @param {Ceilings} counts
 * @param {{ seed?: boolean }} [options]
 * @returns {{ ceilings: Ceilings; raised: { path: string; from: number; to: number }[] }}
 */
export function rewriteCeilings(old, counts, { seed = false } = {}) {
  const raised = Object.entries(counts)
    .filter(([path, n]) => n > (old[path] ?? 0))
    .map(([path, to]) => ({ path, from: old[path] ?? 0, to }));
  if (raised.length > 0 && !seed) return { ceilings: old, raised };
  return {
    ceilings: Object.fromEntries(
      Object.entries(counts)
        .filter(([, n]) => n > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
    raised,
  };
}

/**
 * Carries a file's ceiling to its new path; into a file that has one, the two add up (a merge).
 * @param {Ceilings} ceilings
 * @param {string} from
 * @param {string} to
 * @returns {Ceilings}
 */
export function moveCeiling(ceilings, from, to) {
  if (!(from in ceilings)) throw new Error(`${from} has no ceiling`);
  const { [from]: count, ...rest } = ceilings;
  rest[to] = (rest[to] ?? 0) + count;
  return Object.fromEntries(Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)));
}

/** Writes a rule's ceilings, one sorted key per line. */
function saveCeilings(/** @type {string} */ ruleName, /** @type {Ceilings} */ ceilings) {
  mkdirSync(CEILINGS_DIR, { recursive: true });
  writeFileSync(ceilingsFile(ruleName), JSON.stringify(ceilings, null, 2) + "\n");
}

/** Each file's count of the rule's reports, from a lint run with the ceiling off. */
async function countReports(/** @type {string} */ ruleName) {
  process.env[CEILING_OFF_ENV] = "off";
  const { ESLint } = await import("eslint");
  const { ceilingRules } = await import("./plugin.mjs");
  const ruleId = `caretook/${ruleName}`;
  const patterns = ceilingRules
    .filter((block) => block.rules && ruleId in block.rules)
    .flatMap((block) => /** @type {string[]} */ (block.files ?? []).flat());
  if (patterns.length === 0) throw new Error(`no ceilingRules block turns on ${ruleId} (plugin.mjs)`);
  const eslint = new ESLint({
    cwd: ROOT,
    ruleFilter: ({ ruleId: id }) => id === ruleId,
    errorOnUnmatchedPattern: false,
  });
  /** @type {Ceilings} */
  const counts = {};
  for (const result of await eslint.lintFiles(patterns)) {
    const n = result.messages.filter((m) => m.ruleId === ruleId).length;
    if (n > 0) counts[repoPath(result.filePath)] = n;
  }
  return counts;
}

async function main(/** @type {string[]} */ args) {
  const [ruleName, ...rest] = args;
  if (!ruleName || ruleName.startsWith("-")) {
    console.error("usage: node scripts/eslint/ceiling.mjs <rule> [--seed] | <rule> --move <from> <to>");
    return 2;
  }
  const old = loadCeilings(ruleName);
  if (rest[0] === "--move") {
    const [from, to] = rest.slice(1);
    if (!from || !to) {
      console.error("--move takes <from> <to>, paths from the repo root");
      return 2;
    }
    saveCeilings(ruleName, moveCeiling(old, repoPath(resolve(from)), repoPath(resolve(to))));
    console.log(`moved ${from}'s ceiling to ${to}`);
    return 0;
  }
  const seed = rest.includes("--seed");
  const { ceilings, raised } = rewriteCeilings(old, await countReports(ruleName), { seed });
  if (raised.length > 0 && !seed) {
    console.error(`refused: a ceiling only falls (pass --seed to seed a new rule's):`);
    for (const r of raised) console.error(`  ${r.path}: ${r.from} → ${r.to}`);
    return 1;
  }
  saveCeilings(ruleName, ceilings);
  console.log(`${ceilingsFile(ruleName)}: ${Object.keys(ceilings).length} files`);
  return 0;
}

// Not awaited at the top level: main imports plugin.mjs, which imports this module, and that
// import waits for this module's evaluation to end.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main(process.argv.slice(2))
    .catch((/** @type {Error} */ error) => {
      console.error(error.message);
      return 1;
    })
    .then((code) => {
      process.exitCode = code;
    });
}
