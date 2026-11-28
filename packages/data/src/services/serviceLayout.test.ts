import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A PowerSync PUT goes through `createIfAbsent` (upserted.ts). Only that file
// builds an upsert's result by hand with `asCreated` or `unchanged`; a service
// importing them has written its own create-if-absent. The exceptions below
// keep theirs for the reason given, and the list only shrinks: an exception
// that no longer imports them fails until it is taken off.

const HELPERS = ["asCreated", "unchanged"] as const;

const EXCEPTIONS: Record<string, string> = {
  "todoService.ts": "another topic (data-rights) has this file hot",
  "timelineEntryService.ts":
    "after the identity check a dose records its upload, may restore a deleted dose as created, and checks the future and the medication",
};

const servicesDir = dirname(fileURLToPath(import.meta.url));

/** The upsert helpers a module imports from `./upserted`, by name. */
const upsertHelpersImported = (source: string): string[] => {
  const names: string[] = [];
  for (const match of source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']\.\/upserted["']/g)) {
    for (const spec of (match[1] ?? "").split(",")) {
      const name = spec
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)[0];
      if (name && (HELPERS as readonly string[]).includes(name)) names.push(name);
    }
  }
  return names;
};

/** What breaks the layout: a service importing the helpers unlisted, or a listed one that no longer does. */
const layoutFailures = (files: Record<string, string>, exceptions: Record<string, string>): string[] => {
  const failures: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    if (file === "upserted.ts") continue;
    const imported = upsertHelpersImported(source);
    if (imported.length > 0 && !(file in exceptions))
      failures.push(`${file} imports ${imported.join(", ")}: use createIfAbsent`);
  }
  for (const file of Object.keys(exceptions)) {
    const source = files[file];
    if (source === undefined || upsertHelpersImported(source).length === 0)
      failures.push(`${file} no longer imports the upsert helpers: take it off the exceptions`);
  }
  return failures;
};

// A service refusing input that fails its schema returns `invalid(code, error)`
// (invalid.ts). A service defining its own `invalid` has written that error by
// hand. The exceptions below keep theirs for the reason given, and the list only
// shrinks: an exception that no longer defines one fails until it is taken off.

const INVALID_EXCEPTIONS: Record<string, string> = {
  "accountAdminService.ts": "swept in code-health-7",
  "appointmentSeriesService.ts":
    "swept in code-health-7; another topic (contract-migrations) has this file hot",
  "assistantActionService.ts":
    "takes the issue list it builds itself, paths already joined, beside issues of its own",
  "calendarSettingService.ts": "swept in code-health-7",
  "careRecipientDetailsService.ts": "swept in code-health-7",
  "careRecipientService.ts": "swept in code-health-7",
  "emailSuppressionService.ts": "swept in code-health-7",
  "emergencyContactService.ts": "swept in code-health-7",
  "entryProviderService.ts": "swept in code-health-7",
  "entryTodoService.ts": "swept in code-health-7; another topic (contract-migrations) has this file hot",
  "medicationConditionService.ts": "swept in code-health-7",
  "medicationPassService.ts": "swept in code-health-7",
  "medicationService.ts": "swept in code-health-7",
  "memberSharingService.ts": "swept in code-health-7",
  "noteDocumentService.ts": "swept in code-health-7",
  "recipientAllergyService.ts": "swept in code-health-7",
  "recipientConditionService.ts": "swept in code-health-7",
  "recordTagService.ts": "swept in code-health-7",
  "symptomTypeService.ts": "takes issues it builds itself, with paths already strings, not a parse's error",
  "tagService.ts": "swept in code-health-7",
  "timelineEntryService.ts": "swept in code-health-7; another topic (contract-migrations) has this file hot",
  "todoService.ts": "swept in code-health-7; another topic (contract-migrations) has this file hot",
  "userContactService.ts": "swept in code-health-7",
};

/** Whether a module defines its own `invalid`, as a const, let or function. */
const definesInvalid = (source: string): boolean => /\b(?:const|let|var|function)\s+invalid\b/.test(source);

/** What breaks the layout: a service defining `invalid` unlisted, or a listed one that no longer does. */
const invalidFailures = (files: Record<string, string>, exceptions: Record<string, string>): string[] => {
  const failures: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    if (file === "invalid.ts") continue;
    if (definesInvalid(source) && !(file in exceptions))
      failures.push(`${file} defines its own invalid: use invalid(code, error) from invalid.ts`);
  }
  for (const file of Object.keys(exceptions)) {
    const source = files[file];
    if (source === undefined || !definesInvalid(source))
      failures.push(`${file} no longer defines its own invalid: take it off the exceptions`);
  }
  return failures;
};

const serviceFiles = (): Record<string, string> =>
  Object.fromEntries(
    readdirSync(servicesDir)
      .filter((f) => f.endsWith(".ts") && !/\.test\.tsx?$/.test(f))
      .map((f) => [f, readFileSync(join(servicesDir, f), "utf8")]),
  );

describe("the services' upsert layout", () => {
  it("has no service but upserted.ts and the listed exceptions importing asCreated or unchanged", () => {
    expect(layoutFailures(serviceFiles(), EXCEPTIONS)).toEqual([]);
  });

  it("fails on a service importing asCreated, naming the file", () => {
    const files = {
      "upserted.ts": "export const asCreated = () => {};",
      "fixtureService.ts": 'import { asCreated } from "./upserted";',
    };
    expect(layoutFailures(files, {})).toEqual(["fixtureService.ts imports asCreated: use createIfAbsent"]);
  });

  it("finds the helpers in a multi-line import, renamed or beside others", () => {
    const source = 'import {\n  createIfAbsent,\n  unchanged as same,\n  asCreated,\n} from "./upserted";';
    expect(upsertHelpersImported(source)).toEqual(["unchanged", "asCreated"]);
    expect(upsertHelpersImported('import { createIfAbsent } from "./upserted";')).toEqual([]);
    expect(upsertHelpersImported('import { unchanged } from "./elsewhere";')).toEqual([]);
  });

  it("fails on an exception that no longer imports them, and on one that is gone", () => {
    const files = { "fixtureService.ts": 'import { createIfAbsent } from "./upserted";' };
    expect(layoutFailures(files, { "fixtureService.ts": "why", "goneService.ts": "why" })).toEqual([
      "fixtureService.ts no longer imports the upsert helpers: take it off the exceptions",
      "goneService.ts no longer imports the upsert helpers: take it off the exceptions",
    ]);
  });
});

describe("the services' one invalid", () => {
  it("has no service but invalid.ts and the listed exceptions defining invalid", () => {
    expect(invalidFailures(serviceFiles(), INVALID_EXCEPTIONS)).toEqual([]);
  });

  it("fails on a service defining invalid, naming the file", () => {
    const files = {
      "invalid.ts": "export const invalid = () => {};",
      "fixtureService.ts": "const invalid = (error: z.ZodError) => newError({ code });",
    };
    expect(invalidFailures(files, {})).toEqual([
      "fixtureService.ts defines its own invalid: use invalid(code, error) from invalid.ts",
    ]);
  });

  it("finds a const or function invalid, not a longer name or a call", () => {
    expect(definesInvalid("const invalid = () => x;")).toBe(true);
    expect(definesInvalid("function invalid(error) {}")).toBe(true);
    expect(definesInvalid("const invalidTimeZone = () => x;")).toBe(false);
    expect(definesInvalid('import { invalid } from "./invalid";\nreturn invalid("x:invalid", e);')).toBe(
      false,
    );
  });

  it("fails on an exception that no longer defines one, and on one that is gone", () => {
    const files = { "fixtureService.ts": 'import { invalid } from "./invalid";' };
    expect(invalidFailures(files, { "fixtureService.ts": "why", "goneService.ts": "why" })).toEqual([
      "fixtureService.ts no longer defines its own invalid: take it off the exceptions",
      "goneService.ts no longer defines its own invalid: take it off the exceptions",
    ]);
  });
});
