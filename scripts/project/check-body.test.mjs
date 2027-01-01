// check-body.sh, Caretook's check (risa.json's check hook): its steps, and what a slice, a quick and a full check
// run. What it picks for a diff is check-body-picks.test.mjs's; its reruns, times, build and lint are
// check-body-steps.test.mjs's: three files, so they run side by side (one took over a minute alone).
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { HERE, root, body, TSC, ESLINT, UNIT, ALL, lints, afterStatic } from "./check-body-world.mjs";

describe("check-body.sh", () => {
  /** A slice check of a script, with no test file of its own: run once, for each case that reads it. */
  let plain;
  beforeAll(() => {
    plain = body(["slice", "base0123456789"]);
  });

  it("runs alone, with no .loops/ and no file of the tool's beside it", () => {
    expect(existsSync(join(root, ".loops"))).toBe(false);
    expect(readdirSync(join(root, "scripts"))).toEqual(["project"]);
    expect(plain.status).toBe(0);
    expect(plain.out).toMatch(/^Slice check against base012: typecheck, lint, format, every unit test/);
  });

  it("runs one typegen", () => {
    expect(plain.ran.filter((c) => c === "typegen")).toHaveLength(1);
  });

  it("fails at a failing static step, names it and runs no test", () => {
    for (const [tool, step] of [
      ["exec tsc", "typecheck"],
      ["exec eslint", "lint"],
      ["exec prettier", "format"],
    ]) {
      const r = body(["quick", "base"], tool, { STUB_DIFF: "eslint.config.js" });
      expect(r.status).toBe(7);
      expect(r.step).toBe(step);
      expect(afterStatic(r)).toEqual([]);
    }
  });

  it("the typecheck asks for every package, whichever fails, and names each (B-1335)", () => {
    const tsc = plain.ran.filter((c) => c.endsWith("exec tsc"));
    expect(tsc).toEqual([TSC]);
    for (const flag of [
      "--filter ./apps/*",
      "--filter ./packages/*",
      "--no-bail",
      "--no-sort",
      "--no-reporter-hide-prefix",
    ])
      expect(tsc[0]).toContain(flag);
    const pkg = JSON.parse(readFileSync(join(HERE, "../../package.json"), "utf8"));
    expect(pkg.scripts.typecheck).toBe("pnpm -r --no-bail --no-sort typecheck");
  });

  it("fails at a failing typegen and runs nothing after it", () => {
    const r = body(["full", "base"], "typegen");
    expect(r.status).toBe(7);
    expect(r.step).toBe("typecheck");
    expect(r.ran).toEqual(["typegen"]);
  });

  it("passes a full check when every command passes, and runs no tooling test (the tool runs those)", () => {
    const r = body(["full", "base"]);
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toEqual([ALL, "docs:budget", "build:budget"]);
    expect(lints(r)).toEqual([ESLINT]);
  });

  it("a full check runs what pnpm check runs", () => {
    const pkg = JSON.parse(readFileSync(join(HERE, "../../package.json"), "utf8"));
    expect(pkg.scripts.check).toBe(
      "pnpm format:fix && pnpm lint && pnpm typecheck && pnpm test && pnpm docs:budget",
    );
    expect(pkg.scripts.test).toBe(
      "vitest run --project '!tooling:browser' --project '!project:tooling' --project '!scan:sweep'",
    );
  });

  it("fails a full check at a failing test and names the step", () => {
    const r = body(["full", "base"], "", { STUB_TESTS: "scripts/loops/x.test.mjs:9" });
    expect(r.status).not.toBe(0);
    expect(r.step).toBe("unit");
  });

  it("a slice check that can't list the unit tests runs every one, and only the diff's own test files that still exist", () => {
    writeFileSync(join(root, "a.int.test.ts"), "");
    writeFileSync(join(root, "b.browser.test.tsx"), "");
    const r = body(["slice", "base", "a.int.test.ts", "b.browser.test.tsx", "gone.int.test.ts"]);
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toEqual([
      UNIT,
      "exec vitest run --project integration a.int.test.ts",
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
      "docs:budget",
    ]);
  });

  it("a slice check runs its own component files that web:components:ny includes in both zones (B-757)", () => {
    const today = "apps/web/app/routes/app/groups/timeline/todayCard.browser.test.tsx";
    mkdirSync(join(root, "apps/web/app/routes/app/groups/timeline"), { recursive: true });
    writeFileSync(join(root, today), "");
    writeFileSync(join(root, "b.browser.test.tsx"), "");
    const ny = { STUB_NY: today };
    const both = body(["slice", "base", today, "b.browser.test.tsx"], "", ny);
    expect(both.status).toBe(0);
    expect(both.ran).toContain(
      `exec vitest list --filesOnly --project web:components:ny ${today} b.browser.test.tsx`,
    );
    expect(afterStatic(both)).toEqual([
      UNIT,
      `exec vitest run --project web:components --project ui:components --project web:components:ny ${today} b.browser.test.tsx`,
      "docs:budget",
    ]);
    const la = body(["slice", "base", "b.browser.test.tsx"], "", ny);
    expect(la.status).toBe(0);
    expect(afterStatic(la)).toEqual([
      UNIT,
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
      "docs:budget",
    ]);
  });

  it("an own file whose name only a longer included path contains runs in one zone", () => {
    writeFileSync(join(root, "b.browser.test.tsx"), "");
    const r = body(["slice", "base", "b.browser.test.tsx"], "", { STUB_NY: "xb.browser.test.tsx" });
    expect(afterStatic(r)).toContain(
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
    );
  });

  it("a slice check adds the tests check-companions.mjs names for the diff, once (B-1805)", () => {
    const readTools = "packages/api/src/connectors/readTools.int.test.ts";
    mkdirSync(join(root, "packages/api/src/connectors"), { recursive: true });
    writeFileSync(join(root, readTools), "");
    try {
      const diff = { STUB_DIFF: "packages/api/src/connectors/tools/index.ts" };
      for (const own of [[], [readTools]])
        expect(afterStatic(body(["slice", "base", ...own], "", diff))).toEqual([
          UNIT,
          `exec vitest run --project integration ${readTools}`,
          "docs:budget",
          "build:budget",
        ]);
      expect(afterStatic(body(["slice", "base"]))).toEqual([UNIT, "docs:budget"]);
      // A diff git can't list runs every integration test, companions among them.
      const unlisted = body(["slice", "base"], "", { STUB_DIFF: "!" });
      expect(unlisted.status).toBe(0);
      expect(afterStatic(unlisted)).toContain("exec vitest run --project integration");
    } finally {
      rmSync(join(root, "packages"), { recursive: true, force: true });
    }
  });

  it("a slice check runs the integration tests related to the diff with its own and companion files, each once in one run (B-1813)", () => {
    const readTools = "packages/api/src/connectors/readTools.int.test.ts";
    const related = "packages/data/src/conditionChange.int.test.ts";
    mkdirSync(join(root, "packages/api/src/connectors"), { recursive: true });
    writeFileSync(join(root, readTools), "");
    writeFileSync(join(root, "a.int.test.ts"), "");
    const counts = join(root, "counts");
    try {
      const r = body(["slice", "base", "a.int.test.ts"], "", {
        STUB_DIFF: "packages/api/src/connectors/tools/index.ts,packages/data/src/conditions.ts",
        STUB_RELATED: `a.int.test.ts,${readTools},${related}`,
        RISA_CHECK_COUNTS: counts,
      });
      expect(r.status).toBe(0);
      expect(r.ran).toContain("exec vitest list --filesOnly --project integration --changed base");
      expect(afterStatic(r)).toEqual([
        UNIT,
        `exec vitest run --project integration a.int.test.ts ${readTools} ${related}`,
        "docs:budget",
        "build:budget",
      ]);
      expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("3");
      expect(r.out).toMatch(/slice check: 3 of .*related/);
    } finally {
      rmSync(join(root, "packages"), { recursive: true, force: true });
      rmSync(counts, { force: true });
    }
  });

  it("a slice check whose related tests can't be listed runs every integration test and says so", () => {
    writeFileSync(join(root, "a.int.test.ts"), "");
    for (const [fail, extra] of [
      ["", { STUB_DIFF: "!" }],
      ["--changed", {}],
    ]) {
      const r = body(["slice", "base", "a.int.test.ts"], fail, extra);
      expect(r.status).toBe(0);
      expect(afterStatic(r)).toContain("exec vitest run --project integration");
      expect(r.out).toMatch(/every integration test/);
    }
  });

  it("a slice check with no test files of its own runs only the unit tests", () => {
    expect(plain.status).toBe(0);
    expect(afterStatic(plain)).toEqual([UNIT, "docs:budget"]);
  });

  it("a quick check adds the integration tests related to the diff, and no other component test", () => {
    const r = body(["quick", "base", "a.int.test.ts", "b.browser.test.tsx"]);
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toEqual([
      UNIT,
      "exec vitest run --changed base --passWithNoTests --project integration",
      "exec vitest run --project web:components --project ui:components b.browser.test.tsx",
      "docs:budget",
    ]);
  });

  it("a quick check whose related tests can't be listed runs every integration test and says so", () => {
    writeFileSync(join(root, "a.int.test.ts"), "");
    const r = body(["quick", "base", "a.int.test.ts"], "--changed");
    expect(r.status).toBe(0);
    expect(afterStatic(r)).toContain("exec vitest run --project integration");
    expect(afterStatic(r).join("\n")).not.toMatch(/--changed/);
    expect(r.err).toMatch(/Can't list the integration tests related to the diff against base: running every/);
    expect(r.out).toMatch(/the diff couldn't be listed/);
  });

  it("a quick check adds the companions its --changed run doesn't reach, after it (B-1820)", () => {
    const limits = "packages/api/src/callLimits.int.test.ts";
    const shape = "apps/web/test/fixtureShape.browser.test.tsx";
    mkdirSync(join(root, "packages/api/src"), { recursive: true });
    mkdirSync(join(root, "apps/web/test"), { recursive: true });
    writeFileSync(join(root, limits), "");
    writeFileSync(join(root, shape), "");
    writeFileSync(join(root, "a.int.test.ts"), "");
    const counts = join(root, "counts");
    const diff = "packages/api/src/router.ts,apps/web/app/lib/sync/schema.ts,a.int.test.ts";
    try {
      const r = body(["quick", "base", "a.int.test.ts"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: "a.int.test.ts",
        RISA_CHECK_COUNTS: counts,
      });
      expect(r.status).toBe(0);
      expect(afterStatic(r)).toEqual([
        UNIT,
        "exec vitest run --changed base --passWithNoTests --project integration",
        `exec vitest run --project integration ${limits}`,
        `exec vitest run --project web:components --project ui:components ${shape}`,
        "docs:budget",
        "build:budget",
      ]);
      expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("3");
      expect(r.out).toMatch(/quick check: 3 of .*companion/);
      // A companion the --changed run already reaches runs there only.
      const reached = body(["quick", "base"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: `a.int.test.ts,${limits}`,
      });
      expect(afterStatic(reached)).not.toContain(`exec vitest run --project integration ${limits}`);
    } finally {
      rmSync(join(root, "packages"), { recursive: true, force: true });
      rmSync(join(root, "apps"), { recursive: true, force: true });
      rmSync(counts, { force: true });
    }
  });

  describe("a diff that is only Markdown (B-2033)", () => {
    it("a slice or quick check runs Prettier on its files, the Markdown guards, the lint and the docs budget, no more", () => {
      mkdirSync(join(root, "ops"), { recursive: true });
      writeFileSync(join(root, "ops/drill.md"), "");
      try {
        for (const mode of ["slice", "quick"]) {
          const r = body([mode, "base"], "", { STUB_DIFF: "ops/drill.md,ops/gone.md" });
          expect(r.status).toBe(0);
          expect(r.ran).toEqual([
            "exec prettier --write --list-different ops/drill.md",
            "exec vitest run --project project:unit scripts/build/planRefs.test.mjs",
            "docs:budget",
          ]);
          expect(r.out.split("\n")[0]).toMatch(/only Markdown/);
        }
        const failed = body(["slice", "base"], "exec prettier", { STUB_DIFF: "ops/drill.md" });
        expect(failed.status).toBe(7);
        expect(failed.step).toBe("format");
      } finally {
        rmSync(join(root, "ops"), { recursive: true, force: true });
      }
    });

    it("Markdown beside any other file, or a full check, runs the whole check", () => {
      const mixed = body(["slice", "base"], "", { STUB_DIFF: "ops/drill.md,ops/drill.sh" });
      expect(afterStatic(mixed)).toEqual([UNIT, "docs:budget"]);
      expect(afterStatic(body(["full", "base"], "", { STUB_DIFF: "ops/drill.md" }))).toEqual([
        ALL,
        "docs:budget",
        "build:budget",
      ]);
    });
  });

  it("a slice or quick check whose diff is only scripts/ runs project:unit's tests and the unit tests importing a change, never every unit test (B-2053)", () => {
    // The screenshot generator's change: it imports app modules, which makes no app test related.
    const diff = {
      STUB_DIFF:
        "scripts/browser-checks/marketing-screenshots.mjs,scripts/project/screenshots-upload.mjs,scripts/project/screenshots-upload.test.mjs,docs/x.md",
      STUB_SCRIPT_UNITS: "scripts/ci/lists.test.mjs,scripts/build/pins.test.mjs",
      STUB_RELATED_UNIT: "apps/web/app/routes.test.ts,scripts/ci/lists.test.mjs",
    };
    const narrowed = `${UNIT} apps/web/app/routes.test.ts scripts/build/pins.test.mjs scripts/ci/lists.test.mjs`;
    const counts = join(root, "counts");
    try {
      for (const mode of ["slice", "quick"]) {
        const r = body([mode, "base"], "", { ...diff, RISA_CHECK_COUNTS: counts });
        expect(r.status).toBe(0);
        expect(r.ran).toContain(
          "exec vitest list --filesOnly " + UNIT.slice("exec vitest run ".length) + " --changed base",
        );
        expect(afterStatic(r)[0]).toBe(narrowed);
        expect(afterStatic(r)).not.toContain(UNIT);
        expect(readFileSync(counts, "utf8").split(" ")[0]).toBe("3");
        expect(r.out.split("\n")[0]).toMatch(/only scripts\//);
      }
      // An app file beside the scripts keeps every unit test.
      const app = body(["slice", "base"], "", { ...diff, STUB_DIFF: `${diff.STUB_DIFF},apps/web/app/x.ts` });
      expect(afterStatic(app)[0]).toBe(UNIT);
      // A listing that fails runs every unit test and says so.
      const unlisted = body(["quick", "base"], "--changed", diff);
      expect(unlisted.status).toBe(0);
      expect(afterStatic(unlisted)[0]).toBe(UNIT);
      expect(unlisted.err).toMatch(/Every unit test: Vitest couldn't list/);
    } finally {
      rmSync(counts, { force: true });
    }
  });

  it("a check whose related integration tests are half of them or more says so, naming the changed modules (B-2042)", () => {
    const ALL_FILES = "a.int.test.ts,b.int.test.ts,c.int.test.ts,d.int.test.ts,x.test.ts";
    const diff = "packages/data/src/models/index.ts,packages/data/src/models/x.int.test.ts,docs/x.md";
    for (const mode of ["slice", "quick"]) {
      const wide = body([mode, "base"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: "a.int.test.ts,b.int.test.ts",
        STUB_ALL: ALL_FILES,
      });
      expect(wide.status).toBe(0);
      // Which changed modules it names: "check-body.sh names the cause of a long integration step".
      expect(wide.out).toMatch(/reaches 2 of the 4 integration tests through what it changes/);
      const narrow = body([mode, "base"], "", {
        STUB_DIFF: diff,
        STUB_RELATED: "a.int.test.ts",
        STUB_ALL: ALL_FILES,
      });
      expect(narrow.out).not.toMatch(/integration tests through what it changes/);
    }
  });

  describe("a diff whose only package changes are i18n catalogs (B-1834)", () => {
    const CATALOG = "packages/data/src/i18n/en/profilePages.ts";
    const kept = "packages/data/src/services/profile.int.test.ts";
    // The module graph's verdict, faked: $STUB_REACH is what it prints for the listing.
    const fake = () =>
      writeFileSync(
        join(root, "scripts/project/catalog-reach.mjs"),
        `if (process.argv[2] === "--probe") process.exit(0);\nconsole.log(process.env.STUB_REACH);\n`,
      );
    const real = () =>
      copyFileSync(join(HERE, "catalog-reach.mjs"), join(root, "scripts/project/catalog-reach.mjs"));

    it("a quick check runs only the related integration tests the catalogs reach, and its opening line says how many", () => {
      fake();
      try {
        const r = body(["quick", "base"], "", {
          STUB_DIFF: `${CATALOG},docs/x.md`,
          STUB_RELATED: `${kept},packages/api/src/auth.int.test.ts,packages/api/src/todos.int.test.ts`,
          STUB_REACH: `narrowed 1 3\n${kept}`,
        });
        expect(r.status).toBe(0);
        expect(r.ran).toContain("exec vitest list --filesOnly --project integration --changed base");
        expect(afterStatic(r)).toEqual([
          UNIT,
          `exec vitest run --project integration ${kept}`,
          "docs:budget",
          "build:budget",
        ]);
        expect(r.out.split("\n")[0]).toMatch(
          /of the 3 integration tests related to the diff the 1 .*narrowed/,
        );
      } finally {
        real();
      }
    });

    it("a slice check runs the kept tests with its own files, in one run", () => {
      fake();
      writeFileSync(join(root, "a.int.test.ts"), "");
      try {
        const r = body(["slice", "base", "a.int.test.ts"], "", {
          STUB_DIFF: `${CATALOG},a.int.test.ts`,
          STUB_RELATED: `${kept},packages/api/src/auth.int.test.ts`,
          STUB_REACH: `narrowed 1 2\n${kept}`,
        });
        expect(r.status).toBe(0);
        expect(afterStatic(r)).toContain(`exec vitest run --project integration a.int.test.ts ${kept}`);
        expect(r.out.split("\n")[0]).toMatch(/narrowed/);
      } finally {
        real();
      }
    });

    it("a check the module graph can't be sure of runs today's selection and says why", () => {
      fake();
      try {
        const r = body(["quick", "base"], "", {
          STUB_DIFF: CATALOG,
          STUB_RELATED: kept,
          STUB_REACH: "whole the module graph can't be sure: a require() import in x.ts",
        });
        expect(r.status).toBe(0);
        expect(afterStatic(r)).toContain(
          "exec vitest run --changed base --passWithNoTests --project integration",
        );
        expect(r.out.split("\n")[0]).not.toMatch(/narrowed/);
        expect(r.err).toMatch(/Not narrowed .*a require\(\) import in x\.ts/);
      } finally {
        real();
      }
    });
  });
});
