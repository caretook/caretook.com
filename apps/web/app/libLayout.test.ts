import { readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The layout guard for app/lib (code-layout PRD): one folder per area, named
// after its docs/domain/ doc, plus core/ (helpers no one area owns) and sync/
// (the sync plumbing only). Device queries are <name>.sync.ts in their area's
// folder. Imports are direct file paths, so there are no index files to keep.

const lib = new URL("./lib/", import.meta.url);
const domainDocs = new URL("../../../docs/domain/", import.meta.url);

/** Modules allowed directly under lib/ (none: every module has a folder). */
const TOP_LEVEL: string[] = [];

/**
 * lib/sync/: the client, the device schema, the lazy front door, the page
 * cache, live rows, first sync, the tile cache (remembered live answers), the
 * startup steps the loading screen shows (B-957), and the uploader
 * (sync-safety: the connector's upload, and what didn't save).
 */
const SYNC_PLUMBING = [
  "client.test.ts",
  "client.ts",
  "firstSync.ts",
  "index.test.ts",
  "index.ts",
  "pageCache.test.ts",
  "pageCache.ts",
  "remembered.test.ts",
  "remembered.ts",
  "schema.test.ts",
  "schema.ts",
  "startup.test.ts",
  "startup.ts",
  "useLiveRows.ts",
  "useRememberedQuery.ts",
  "uploader.ts",
  "uploader.browser.test.tsx",
  "deviceWrites.browser.test.tsx",
  "uploadTries.ts",
  "uploadTries.test.ts",
];

const areas = readdirSync(domainDocs)
  .filter((f) => f.endsWith(".md"))
  .map((f) => f.slice(0, -3));

/** Every file under lib/, as a path relative to it. */
const files = readdirSync(lib, { recursive: true, encoding: "utf8" }).filter((f) =>
  statSync(new URL(f, lib)).isFile(),
);

const folderOf = (f: string) => (f.includes("/") ? f.slice(0, f.indexOf("/")) : null);

describe("app/lib layout", () => {
  it("has no module directly under lib/", () => {
    expect(files.filter((f) => !f.includes("/") && !TOP_LEVEL.includes(f))).toEqual([]);
  });

  it("names every folder after an area doc, or core or sync", () => {
    const folders = new Set(files.map(folderOf).filter((f) => f !== null));
    expect([...folders].filter((f) => f !== "core" && f !== "sync" && !areas.includes(f))).toEqual([]);
  });

  it("keeps only the sync plumbing in lib/sync/", () => {
    const inSync = files.filter((f) => f.startsWith("sync/")).map((f) => f.slice("sync/".length));
    expect(inSync.filter((f) => !SYNC_PLUMBING.includes(f))).toEqual([]);
  });

  it("puts every device query (*.sync.ts) in an area folder", () => {
    const misplaced = files
      .filter((f) => /\.sync\.(tsx?|test\.ts|browser\.test\.tsx)$/.test(f))
      .filter((f) => {
        const folder = folderOf(f);
        return folder === null || folder === "core" || folder === "sync" || !areas.includes(folder);
      });
    expect(misplaced).toEqual([]);
  });

  it("has no index files (imports name the module)", () => {
    expect(files.filter((f) => /(^|\/)index\.tsx?$/.test(f) && f !== "sync/index.ts")).toEqual([]);
  });
});

// SQL lives in device-query modules (*.sync.ts) and the sync plumbing
// (lib/sync/); a test's world (a module importing vitest) is test code and
// may read rows to assert on them. The files below still hold some and are listed with a reason;
// the list only shrinks: a listed file with no SQL left fails until it is
// taken off.

const app = new URL("./", import.meta.url);

/** Files under app/ that may hold SQL, with why. */
const SQL_EXCEPTIONS: Record<string, string> = {
  "components/todos/useLinkSearch.ts": "moves in code-health-6",
  "lib/care-groups/useMemberLooks.tsx": "moves in code-health-6",
  "routes/app/groups/entry/EntryCancelledBanner.tsx": "moves in code-health-6",
  "routes/app/groups/entry/EntryWithRow.tsx": "moves in code-health-6",
  "routes/app/groups/entry/loadEntry.ts": "moves in code-health-6",
  "routes/app/groups/medication/loadMedication.ts": "moves in code-health-6",
  "routes/app/groups/planner/upcomingContact.ts": "moves in code-health-6",
  "routes/app/groups/planner/upcomingQueries.ts": "moves in code-health-6",
  "routes/app/groups/provider/loadProvider.ts": "moves in code-health-6",
  "routes/app/groups/search/loadSearch.ts": "moves in code-health-6",
  "routes/app/groups/search/useEasyOpened.ts": "moves in code-health-6",
  "routes/app/groups/search/useSearchPage.ts": "moves in code-health-6",
  "routes/app/groups/timeline/InviteSomeoneCard.tsx": "moves in code-health-6",
  "routes/app/groups/timeline/daySummaryRows.ts": "moves in code-health-6",
  "routes/app/groups/timeline/easyRows.ts": "moves in code-health-6",
  "routes/app/groups/timeline/edit/route.tsx": "moves in code-health-6",
  "routes/app/groups/timeline/pass/route.tsx": "moves in code-health-6",
  "routes/app/groups/todo/loadTodo.ts": "moves in code-health-6",
  "routes/app/groups/todos/new/route.tsx": "moves in code-health-6",
};

/**
 * The text of every string and template literal in a TypeScript source, with
 * comments skipped and each template's `${…}` read as `_` (its nested
 * literals are listed on their own).
 */
export const stringLiterals = (source: string): string[] => {
  const found: string[] = [];
  // One entry per open template: its text so far and the brace depth of the
  // `${` it is waiting to close (-1 while reading the template's own text).
  const templates: { text: string; depth: number }[] = [];
  let depth = 0;
  let last = "";
  let i = 0;
  const readQuoted = (quote: string) => {
    let text = "";
    i++;
    while (i < source.length && source[i] !== quote && source[i] !== "\n") {
      if (source[i] === "\\") i++;
      text += source[i] ?? "";
      i++;
    }
    i++;
    return text;
  };
  const readTemplateText = () => {
    const template = templates[templates.length - 1]!;
    while (i < source.length) {
      const c = source[i];
      if (c === "\\") {
        template.text += source[i + 1] ?? "";
        i += 2;
      } else if (c === "`") {
        i++;
        found.push(templates.pop()!.text);
        last = "`";
        return;
      } else if (c === "$" && source[i + 1] === "{") {
        template.text += "_";
        template.depth = depth;
        depth++;
        i += 2;
        last = "{";
        return;
      } else {
        template.text += c;
        i++;
      }
    }
  };
  while (i < source.length) {
    const c = source[i]!;
    const next = source[i + 1];
    if (c === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
    } else if (c === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
    } else if (c === "'" || c === '"') {
      found.push(readQuoted(c));
      last = c;
    } else if (c === "`") {
      templates.push({ text: "", depth: -1 });
      i++;
      readTemplateText();
    } else if (
      c === "/" &&
      (last === "" ||
        "(,=:[!&|?{};+-*%<>~^".includes(last) ||
        /\b(return|typeof|case)$/.test(source.slice(Math.max(0, i - 8), i).trimEnd()))
    ) {
      // A regular expression literal: skip it, classes included.
      i++;
      let inClass = false;
      while (i < source.length && source[i] !== "\n" && (inClass || source[i] !== "/")) {
        if (source[i] === "\\") i++;
        else if (source[i] === "[") inClass = true;
        else if (source[i] === "]") inClass = false;
        i++;
      }
      i++;
      last = "/";
    } else if (c === "{") {
      depth++;
      i++;
      last = c;
    } else if (c === "}") {
      depth--;
      i++;
      const template = templates[templates.length - 1];
      if (template && template.depth === depth) {
        template.depth = -1;
        readTemplateText();
      } else last = c;
    } else {
      if (!/\s/.test(c)) last = c;
      i++;
    }
  }
  return found;
};

const SQL = /\bSELECT |\bINSERT INTO\b|\bUPDATE\s+\S+\s+SET\b|\bDELETE FROM\b/;

/** Whether a source holds SQL in a string or template. */
export const holdsSql = (source: string) => stringLiterals(source).some((text) => SQL.test(text));

/** A test's world: a module importing vitest. */
const TEST_SUPPORT = /from ["'](vitest|vitest\/browser)["']/;

/** Where SQL may live: a device-query module, the sync plumbing, or a test's world. */
const sqlHome = (file: string, source: string) =>
  /\.sync\.tsx?$/.test(file) || file.startsWith("lib/sync/") || TEST_SUPPORT.test(source);

/** What breaks the rule: SQL in an unlisted file, or a listed one with none left. */
export const sqlFailures = (
  sources: Record<string, string>,
  exceptions: Record<string, string>,
): string[] => {
  const failures: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    if (sqlHome(file, source) || file in exceptions || !holdsSql(source)) continue;
    failures.push(`${file} holds SQL: move it to a device-query module (*.sync.ts)`);
  }
  for (const file of Object.keys(exceptions)) {
    const source = sources[file];
    if (source === undefined || !holdsSql(source))
      failures.push(`${file} holds no SQL: take it off the exceptions`);
  }
  return failures;
};

/** Every non-test TypeScript source under app/, by its path relative to it. */
const appSources = (): Record<string, string> =>
  Object.fromEntries(
    readdirSync(app, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith(".d.ts"))
      .map((f) => [f, readFileSync(new URL(f, app), "utf8")]),
  );

describe("SQL outside device-query modules", () => {
  it("has none but in *.sync.ts, lib/sync/ and the listed exceptions", () => {
    expect(sqlFailures(appSources(), SQL_EXCEPTIONS)).toEqual([]);
  });

  it("refuses a loader holding a query and a listed file with none left, naming each", () => {
    const sources = {
      "routes/app/groups/thing/loadThing.ts": 'const q = { sql: "SELECT id FROM thing WHERE id = ?" };',
      "routes/app/groups/thing/route.tsx": "export const name = `the ${kind} thing`;",
      "lib/things/things.sync.ts": "const q = `DELETE FROM thing WHERE id = ?`;",
      "lib/sync/client.ts": "await db.execute(`UPDATE thing SET name = ?`);",
      "routes/app/groups/thing/thingWorld.tsx":
        'import { userEvent } from "vitest/browser";\nconst q = "SELECT 1";',
    };
    expect(sqlFailures(sources, { "routes/app/groups/thing/route.tsx": "moves later" })).toEqual([
      "routes/app/groups/thing/loadThing.ts holds SQL: move it to a device-query module (*.sync.ts)",
      "routes/app/groups/thing/route.tsx holds no SQL: take it off the exceptions",
    ]);
  });

  it("finds SQL in strings and templates, not in comments, prose or regular expressions", () => {
    expect(holdsSql("const a = 'INSERT INTO thing (id) VALUES (?)';")).toBe(true);
    expect(holdsSql("const a = `UPDATE ${table} SET name = ?`;")).toBe(true);
    expect(holdsSql("const a = `x ${`SELECT * FROM t`} y`;")).toBe(true);
    expect(holdsSql("const a = `${b ? 'and' : ''} WHERE`; // SELECT * FROM thing")).toBe(false);
    expect(holdsSql('/* "DELETE FROM thing" */ const a = "Select a date";')).toBe(false);
    expect(holdsSql('const re = /SELECT \'/; const b = "ok";')).toBe(false);
    expect(holdsSql('const a = "Update the name, then set it";')).toBe(false);
  });
});
