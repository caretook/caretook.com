// check-companions.mjs: a change adds the registry-style tests that reach it by
// enumeration, not by import, and a neighbouring change doesn't.
import { describe, expect, it } from "vitest";
import { companionTests } from "./check-companions.mjs";

const CALL_LIMITS = "packages/api/src/callLimits.int.test.ts";
const EXPORT = "packages/data/src/services/accountExport.int.test.ts";
const FIXTURES = "apps/web/test/fixtureShape.browser.test.tsx";

describe("check-companions.mjs", () => {
  it.each([
    ["packages/api/src/router.ts", CALL_LIMITS],
    ["packages/api/src/procedures.ts", CALL_LIMITS],
    ["packages/api/src/sync.ts", CALL_LIMITS],
    ["packages/api/src/care-groups/invites.ts", CALL_LIMITS],
    ["packages/api/src/connectors/connector.ts", CALL_LIMITS],
    ["packages/data/src/db/schema/index.ts", EXPORT],
    ["packages/data/src/db/schema/timeline/vitals.ts", EXPORT],
    ["apps/web/app/lib/sync/schema.ts", FIXTURES],
  ])("a change to %s adds %s", (file, test) => {
    expect(companionTests([file])).toEqual([test]);
  });

  it.each([
    "packages/api/src/care-groups/invites.int.test.ts",
    "packages/api/src/rateLimit.ts",
    "packages/api/src/connectors/registry.ts",
    "packages/data/src/db/schema/timeline/vitals.test.ts",
    "packages/data/src/db/seeds/index.ts",
    "packages/data/src/services/exportService.ts",
    "apps/web/app/lib/sync/schema.test.ts",
    "apps/web/app/lib/sync/client.ts",
  ])("a change to its neighbour %s adds none of them", (file) => {
    expect(companionTests([file])).toEqual([]);
  });

  it("a connector tool adds the read tools' test, not the call limits'", () => {
    expect(companionTests(["packages/api/src/connectors/tools/search.ts"])).toEqual([
      "packages/api/src/connectors/readTools.int.test.ts",
    ]);
  });

  it("names each test once for a diff several rules match", () => {
    expect(
      companionTests([
        "packages/api/src/router.ts",
        "packages/api/src/app-shell/me.ts",
        "apps/web/app/lib/sync/schema.ts",
        "packages/data/src/db/schema/index.ts",
      ]),
    ).toEqual([CALL_LIMITS, EXPORT, FIXTURES]);
  });
});
