import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MIGRATIONS_FOLDER, readJournal } from "./migrate";

// drizzle's migrator skips, in silence, an entry whose `when` isn't newer than
// the last one applied, so a migration moved behind another needs a new `when`.
describe("the migration journal", () => {
  const entries = readJournal();

  it("numbers its entries 0 to n-1", () => {
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.map((e) => e.idx)).toEqual(entries.map((_, i) => i));
  });

  it("has `when` strictly increasing in file order", () => {
    const byFile = [...entries].sort((a, b) => (a.tag < b.tag ? -1 : 1));
    expect(entries.map((e) => e.tag)).toEqual(byFile.map((e) => e.tag));
    const late = byFile.filter((e, i) => i > 0 && e.when <= (byFile[i - 1]?.when ?? 0)).map((e) => e.tag);
    expect(late).toEqual([]);
  });

  it("has an entry for each .sql file and a file for each entry", () => {
    const files = readdirSync(MIGRATIONS_FOLDER).filter((f) => f.endsWith(".sql"));
    expect(entries.map((e) => `${e.tag}.sql`).sort()).toEqual(files.sort());
  });
});
