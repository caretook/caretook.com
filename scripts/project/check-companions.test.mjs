// check-companions.mjs: a change adds the registry-style tests that reach it by
// enumeration, not by import, and a neighbouring change doesn't.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  catalogOnly,
  catalogWordTests,
  companionTests,
  oldCatalogWords,
  reachedFromPackages,
} from "./check-companions.mjs";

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
    ["packages/data/src/i18n/es/emails.ts", "packages/notifications/src/reminders.int.test.ts"],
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

  describe("catalogOnly: whether a diff's --changed integration tests can be dropped (B-1834)", () => {
    const EN = "packages/data/src/i18n/en/profilePages.ts";
    const ES = "packages/data/src/i18n/es/profilePages.ts";
    const none = () => new Set();

    it("drops them for catalogs alone, or with app files no integration test loads", () => {
      expect(catalogOnly([EN, ES], none)).toBe(true);
      expect(catalogOnly(["packages/data/src/i18n/en/labels/vitals.ts"], none)).toBe(true);
      expect(catalogOnly([EN, "apps/web/app/routes/app/profile.tsx", "docs/x.md"], none)).toBe(true);
    });

    it.each([
      ["a service beside them", [EN, ES, "packages/data/src/services/todoService.ts"]],
      ["the i18n index beside them", [EN, "packages/data/src/i18n/index.ts"]],
      ["a package.json beside them", [EN, "apps/web/package.json"]],
      ["a Vitest config beside them", [EN, "vitest.config.ts"]],
      ["no catalog", ["apps/web/app/routes/app/profile.tsx"]],
    ])("keeps them for %s", (_, changed) => {
      expect(catalogOnly(changed, none)).toBe(false);
    });

    it("keeps them for an app file an integration test loads, as the real tree has it", () => {
      const url = "apps/web/app/lib/app-shell/appUrls.ts";
      expect(reachedFromPackages()).toContain(url);
      expect(catalogOnly([EN, url])).toBe(false);
    });

    describe("catalogWordTests finds the integration tests a rewording's old words reach", () => {
      // A tree of integration tests, each asserting some catalog words as a real one might.
      const TESTS = {
        whole: 'expect(m).toBe("The bottom number must be lower than the top one.");',
        part: 'expect(text).toContain("sign in and choose New care group");',
        short: 'await page.click("Undo");',
        undone: 'expect(log).toContain("Undone by the owner");',
        quoted: 'expect(help).toContain("don\'t share your code with anyone");',
        none: 'expect(n).toBe("Something else entirely");',
      };
      const picked = (patch) => {
        const root = mkdtempSync(join(tmpdir(), "catalog-words-"));
        try {
          mkdirSync(join(root, "packages/api/src"), { recursive: true });
          for (const [name, body] of Object.entries(TESTS))
            writeFileSync(join(root, `packages/api/src/${name}.int.test.ts`), body);
          return catalogWordTests(oldCatalogWords(patch), root).map((f) => f.split("/").pop());
        } finally {
          rmSync(root, { recursive: true, force: true });
        }
      };

      it.each([
        ["a whole sentence", '-    order: "The bottom number must be lower than the top one.",', "whole"],
        [
          "a sentence a test holds part of",
          '-    ifYou: "If it was you, sign in and choose New care group.",',
          "part",
        ],
        ["a short word only as a whole literal", '-  undo: "Undo",', "short"],
        [
          "a line inside a multi-line literal, apostrophe and all",
          "-  Please don't share your code with anyone, ever.",
          "quoted",
        ],
        ["text cut at a placeholder", '-  n: "{{count}} sign in and choose New care group",', "part"],
      ])("%s", (_, line, test) => {
        expect(picked(`--- a/packages/data/src/i18n/en/x.ts\n${line}\n+  x: "new words",`)).toEqual([
          `${test}.int.test.ts`,
        ]);
      });
    });
  });
});
