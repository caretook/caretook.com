// The test files a slice check runs beside the diff's own (check-body.sh): a change
// whose breakage shows first in a test that reaches it only through an import, so the
// tool's check plan (scripts/project/check-plan-rules.json, whose keys the tool fixes)
// never names that test. Each rule: a path pattern from the repo's root, the tests a
// matching change adds, and why.
//   node scripts/project/check-companions.mjs < changed-files
//   → the tests the changed files add, one per line, each once
//   node scripts/project/check-companions.mjs --all
//   → every rule's tests (the diff couldn't be listed), one per line, each once
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** @type {readonly { match: RegExp, tests: readonly string[], why: string }[]} */
export const COMPANIONS = [
  {
    match: /^packages\/api\/src\/connectors\/tools\//,
    tests: ["packages/api/src/connectors/readTools.int.test.ts"],
    why: "every connector tool joins the read tools' privacy and ids cases",
  },
  {
    // The router, the procedure builders, the sync upload procedure, and the modules
    // directly in an area's folder, where its procedures live (not its tests). The
    // connectors' folder is the MCP server's: only its connector.ts is oRPC.
    match:
      /^packages\/api\/src\/(?:(?:router|procedures|sync)\.ts|connectors\/connector\.ts|(?!connectors\/)[^/]+\/[^/.]+\.ts)$/,
    tests: ["packages/api/src/callLimits.int.test.ts"],
    why: "every oRPC procedure the router serves needs a call limit in CALL_LIMITS",
  },
  {
    // The data schema's area folders and their index (not their unit tests).
    match: /^packages\/data\/src\/db\/schema\/(?:index|[^/]+\/[^/.]+)\.ts$/,
    tests: ["packages/data/src/services/accountExport.int.test.ts"],
    why: "every table the export spec exports needs a row in the account export",
  },
  {
    match: /^apps\/web\/app\/lib\/sync\/schema\.ts$/,
    tests: ["apps/web/test/fixtureShape.browser.test.tsx"],
    why: "every device table needs a server schema, or a reason, and a default fixture",
  },
];

/**
 * The tests the changed files add, in rule order, each once.
 * @param {readonly string[]} changed paths from the repo's root
 * @param {typeof COMPANIONS} [rules]
 */
export function companionTests(changed, rules = COMPANIONS) {
  const tests = new Set();
  for (const rule of rules)
    if (changed.some((f) => rule.match.test(f))) for (const t of rule.tests) tests.add(t);
  return [...tests];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const all = process.argv[2] === "--all";
  const tests = all
    ? [...new Set(COMPANIONS.flatMap((r) => r.tests))]
    : companionTests(readFileSync(0, "utf8").split("\n").filter(Boolean));
  for (const t of tests) console.log(t);
}
