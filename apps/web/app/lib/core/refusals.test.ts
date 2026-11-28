import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { invalid, refuse } from "./api";

// A device writer refuses with the core `refuse` and `invalid` (core/api.ts)
// and checks the writer roles with `canWrite` (timeline/timeline.sync.ts,
// beside `groupFor`). A device-query module defining its own has drifted from
// them. The exceptions below keep theirs for the reason given, and the list
// only shrinks: an exception that no longer defines one fails until it is
// taken off.

const HELPERS = ["refuse", "invalid", "canWrite"] as const;

/** The modules the shared helpers live in: timeline's `invalid` is the core one with its message. */
const HOMES = ["timeline/timeline.sync.ts"];

const SWEPT = "swept in code-health-7";

const EXCEPTIONS: Record<string, string> = {
  "appointments/appointments.sync.ts": SWEPT,
  "appointments/series.sync.ts": SWEPT,
  "assistant/quickEntry.sync.ts": SWEPT,
  "care-periods/carePeriods.sync.ts": SWEPT,
  "medications/allergies.sync.ts": SWEPT,
  "medications/medicationPasses.sync.ts": SWEPT,
  "medications/medications.sync.ts": SWEPT,
  "profiles/conditions.sync.ts": SWEPT,
  "tags/tags.sync.ts": SWEPT,
  "todos/entryTodos.sync.ts": SWEPT,
  "todos/todos.sync.ts": SWEPT,
};

const libDir = fileURLToPath(new URL("..", import.meta.url));

/** The shared helpers a module defines for itself, by name. */
const helpersDefined = (source: string): string[] =>
  HELPERS.filter((name) =>
    new RegExp(String.raw`(?:^|\n)\s*(?:export\s+)?(?:const|let|function|async\s+function)\s+${name}\b`).test(
      source,
    ),
  );

/** What breaks the rule: a module defining a helper unlisted, or a listed one that no longer does. */
const refusalFailures = (files: Record<string, string>, exceptions: Record<string, string>): string[] => {
  const failures: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    if (HOMES.includes(file)) continue;
    const defined = helpersDefined(source);
    if (defined.length > 0 && !(file in exceptions))
      failures.push(`${file} defines ${defined.join(", ")}: use the shared ones`);
  }
  for (const file of Object.keys(exceptions)) {
    const source = files[file];
    if (source === undefined || helpersDefined(source).length === 0)
      failures.push(`${file} no longer defines its own helpers: take it off the exceptions`);
  }
  return failures;
};

/** Every device-query module (`*.sync.ts`) under lib/, by its path from lib/. */
const deviceQueryModules = (): Record<string, string> =>
  Object.fromEntries(
    readdirSync(libDir, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".sync.ts"))
      .map((f) => [
        relative(libDir, join(libDir, f)).split("\\").join("/"),
        readFileSync(join(libDir, f), "utf8"),
      ]),
  );

describe("refuse and invalid", () => {
  it("refuse gives a refusal with the message and no issues by default", () => {
    expect(refuse("That entry is gone.")).toEqual({ ok: false, error: "That entry is gone.", issues: [] });
  });

  it("refuse keeps the issues it is given", () => {
    const issues = [{ path: "practiceId", message: "Choose a practice" }];
    expect(refuse("The practice must be a practice", issues)).toEqual({
      ok: false,
      error: "The practice must be a practice",
      issues,
    });
  });

  it("invalid gives the message and each issue at its dotted path", () => {
    const error = {
      issues: [
        { path: ["phones", 0, "number"], message: "Enter a phone number" },
        { path: ["name"], message: "Enter a name" },
        { path: [], message: "Something is off" },
      ],
    };
    expect(invalid("The provider is invalid", error)).toEqual({
      ok: false,
      error: "The provider is invalid",
      issues: [
        { path: "phones.0.number", message: "Enter a phone number" },
        { path: "name", message: "Enter a name" },
        { path: "", message: "Something is off" },
      ],
    });
  });
});

describe("the device writers' refusals", () => {
  it("has no device-query module but the homes and the listed exceptions defining refuse, invalid or canWrite", () => {
    const files = deviceQueryModules();
    expect(Object.keys(files)).toContain("providers/providers.sync.ts");
    expect(refusalFailures(files, EXCEPTIONS)).toEqual([]);
  });

  it("keeps the provider module off the exceptions", () => {
    expect(EXCEPTIONS).not.toHaveProperty("providers/providers.sync.ts");
  });

  it("fails on a module defining its own helper, naming the file", () => {
    const files = { "fixtures/fixture.sync.ts": "const refuse = (error: string) => ({ ok: false, error });" };
    expect(refusalFailures(files, {})).toEqual([
      "fixtures/fixture.sync.ts defines refuse: use the shared ones",
    ]);
  });

  it("fails on a stale exception", () => {
    const files = { "fixtures/fixture.sync.ts": 'import { refuse } from "../core/api";' };
    expect(refusalFailures(files, { "fixtures/fixture.sync.ts": SWEPT })).toEqual([
      "fixtures/fixture.sync.ts no longer defines its own helpers: take it off the exceptions",
    ]);
  });

  it("finds a definition however it is declared, and not a use or a longer name", () => {
    expect(helpersDefined("export const canWrite = async () => true;")).toEqual(["canWrite"]);
    expect(helpersDefined("async function invalid() {}")).toEqual(["invalid"]);
    expect(helpersDefined("  const refuse = (e: string) => e;")).toEqual(["refuse"]);
    expect(helpersDefined("return invalid(PROVIDER_INVALID, parsed.error);")).toEqual([]);
    expect(helpersDefined("const refuseLater = 1; const canWriteAll = 2;")).toEqual([]);
  });
});
