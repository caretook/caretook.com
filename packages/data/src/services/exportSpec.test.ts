import type { Column, Table } from "drizzle-orm";

import { getTableColumns, isTable } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { EXPORT_SPEC } from "./exportService";

// The "Download my data" spec's cover of the schema. No database: a unit test,
// so every check that adds a table runs it.

const columnsOf = (value: Table): Record<string, Column> => getTableColumns(value);
const tables = Object.entries(schema).flatMap(([key, value]) =>
  isTable(value) ? [{ key, columns: columnsOf(value) }] : [],
);
const exported = Object.entries(EXPORT_SPEC.exported);
const exportedNames = Object.keys(EXPORT_SPEC.exported) as (keyof typeof EXPORT_SPEC.exported)[];

describe("EXPORT_SPEC", () => {
  it("has every table with a group id, in the file or never, and no other", () => {
    const grouped = tables
      .filter(({ columns }) => Object.values(columns).some((column) => column.name === "group_id"))
      .map(({ key }) => key);
    const listed = [...exportedNames, ...Object.keys(EXPORT_SPEC.never)];
    expect([...new Set(listed)].sort()).toEqual([...listed].sort());
    expect(listed.sort()).toEqual(grouped.sort());
  });

  it("lists only columns that exist", () => {
    for (const [key, { omit, parents }] of exported) {
      const columns = Object.keys(tables.find((t) => t.key === key)!.columns);
      expect(columns, key).toEqual(expect.arrayContaining([...omit, ...Object.keys(parents)]));
    }
  });

  it("leaves out every column of an exported table named for a secret", () => {
    for (const [key, { omit }] of exported) {
      const secrets = Object.keys(tables.find((t) => t.key === key)!.columns).filter((column) =>
        /token|hash|secret|cipher|sealed|password/i.test(column),
      );
      expect(omit, key).toEqual(expect.arrayContaining(secrets));
    }
  });
});
