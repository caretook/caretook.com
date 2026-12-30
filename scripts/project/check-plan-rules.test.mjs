// The check's rules beyond the tool's check plan: check-companions.mjs, the tests a
// slice check adds for a diff that reaches them only through an import.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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

// The tier a landing proposes, by the core's check plan on check-plan-rules.json.
describe("check-plan-rules.json", () => {
  const propose = (/** @type {string} */ file) =>
    execFileSync("node", [`${ROOT}/node_modules/risa/loops/check-plan.mjs`, "--propose"], {
      cwd: ROOT,
      input: `${file}\n`,
      encoding: "utf8",
    }).split("\n")[0];

  it("gives the help site's package.json its pages' tier, every other package.json the suite (B-2224)", () => {
    const page = propose("apps/docs/src/content/docs/start/welcome.mdx");
    expect(page).not.toBe("full");
    expect(propose("apps/docs/package.json")).toBe(page);
    for (const manifest of ["package.json", "apps/web/package.json", "packages/data/package.json"])
      expect(propose(manifest), manifest).toBe("full");
  });

  it("gives the Prettier config the static tier, the suite to no formatting change (B-3048)", () => {
    for (const file of [".prettierignore", ".prettierrc.json"]) expect(propose(file), file).toBe("static");
  });

  it("gives rules the screens run the components tier, server code the integration one (B-4334)", () => {
    for (const file of [
      "packages/data/src/domain/medications/dueDoses.ts",
      "packages/data/src/db/schema/medications/medication.ts",
      "packages/ui/src/Button.tsx",
    ])
      expect(propose(file), file).toBe("components");
    for (const file of [
      "packages/data/src/services/documentService.ts",
      "packages/data/src/domain/medications/dueDoses.test.ts",
    ])
      expect(propose(file), file).toBe("integration");
  });

  it("follows the data package's exports: what screens import is at components, server-only words aren't (B-4725)", () => {
    const { exports } = JSON.parse(readFileSync(`${ROOT}/packages/data/package.json`, "utf8"));
    // The package itself is server only; the rest is client-safe, or (the server's text) run by component tests.
    for (const [name, path] of Object.entries(exports))
      if (name !== ".") {
        const file = `packages/data/${path.replace("./", "").replace("*", "timeline")}`;
        expect(propose(file), name).toBe("components");
      }
    const words = "packages/data/src/i18n";
    const text = (/** @type {string} */ path) => readFileSync(`${ROOT}/${words}/${path}.ts`, "utf8");
    const spanish = [...text("es/serverOnly").matchAll(/^import \w+ from "\.\/(\w+)";$/gm)].map((m) => m[1]);
    // What the server's own module hands out by name, English first.
    const english = (/^export \{ ([\w, ]+) \};$/m.exec(text("server"))?.[1] ?? "").split(", ");
    const names = [...new Set([...spanish, ...english])];
    expect(english.toSorted()).toEqual(spanish.toSorted());
    expect(names.length).toBeGreaterThan(0);
    for (const file of ["es/serverOnly", ...names.flatMap((n) => [`en/${n}`, `es/${n}`])])
      expect(propose(`${words}/${file}.ts`), file).toBe("integration");
  });

  it("knows the folders only unit and tooling tests cover (B-3429, B-4646, B-4679)", () => {
    for (const file of [
      "tools/deploy/pnpm-workspace.yaml",
      "scripts/data/buildDrugNames.mjs",
      "scripts/scan-check/checkLeak.mjs",
    ])
      expect(propose(file), file).toBe("unit");
  });

  it("gives the brand kit the static tier, whatever its file type (B-3335)", () => {
    for (const file of ["docs/brand/index.html", "docs/brand/logo.svg", "docs/brand/OFL.txt"])
      expect(propose(file), file).toBe("static");
  });
});
