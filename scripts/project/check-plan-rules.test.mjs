// The check's rules beyond the tool's check plan: check-companions.mjs, the tests a
// slice check adds for a diff that reaches them only through an import.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COMPANIONS, companionTests } from "./check-companions.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const READ_TOOLS = "packages/api/src/connectors/readTools.int.test.ts";

describe("check-companions.mjs", () => {
  it("a change to the connector tools' index, or a new tool beside it, adds the read tools' test", () => {
    expect(companionTests(["packages/api/src/connectors/tools/index.ts"])).toEqual([READ_TOOLS]);
    expect(companionTests(["docs/x.md", "packages/api/src/connectors/tools/listOutsideContacts.ts"])).toEqual(
      [READ_TOOLS],
    );
  });

  it("an unrelated diff adds nothing, a connector file outside tools/ included", () => {
    expect(companionTests(["packages/api/src/connectors/registry.ts", "apps/web/app/root.tsx"])).toEqual([]);
  });

  it("names only test files that exist, so a moved test can't drop out silently", () => {
    for (const rule of COMPANIONS)
      for (const t of rule.tests) {
        expect(t).toMatch(/\.(int\.test\.ts|browser\.test\.tsx)$/);
        expect(existsSync(`${ROOT}/${t}`), t).toBe(true);
      }
  });

  it("its command line reads the changed files and prints each test once", () => {
    const r = spawnSync("node", [`${ROOT}/scripts/project/check-companions.mjs`], {
      input: "packages/api/src/connectors/tools/index.ts\npackages/api/src/connectors/tools/search.ts\n",
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`${READ_TOOLS}\n`);
  });
});
