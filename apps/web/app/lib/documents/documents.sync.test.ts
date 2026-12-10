import type { DocumentRow } from "./documents.sync";

import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { recipientDocuments } from "../sync/schema";
import { documentsQuery, toDocument, toDocuments } from "./documents.sync";

// The device's documents read from its local copy (the device schema's table
// in SQLite). Fictional rows: random-looking keys, no files.

type Value = string | number | null;

const row = (overrides: Partial<DocumentRow> = {}): DocumentRow => ({
  id: "d1",
  group_id: "g1",
  recipient_id: "r1",
  kind: "directive",
  entry_id: null,
  name: "Grandma Edie's DNR",
  mime: "image/jpeg",
  file_bytes: 120_000,
  preview_bytes: 8_000,
  file_key: "k-file-1",
  preview_key: "k-preview-1",
  wrapped_key: "d3JhcHBlZA==",
  state: "ready",
  deleted_at: null,
  created_at: "2026-11-12T22:20:00.000000Z",
  updated_at: "2026-11-12T22:20:00.000000Z",
  created_by: "u1",
  updated_by: "u1",
  ...overrides,
});

const device = (rows: DocumentRow[]) => {
  const sqlite = new DatabaseSync(":memory:");
  const { name, columns } = getTableConfig(recipientDocuments);
  sqlite.exec(`CREATE TABLE ${name} (${columns.map((c) => c.name).join(", ")})`);
  for (const r of rows) {
    const keys = Object.keys(r);
    sqlite
      .prepare(`INSERT INTO ${name} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`)
      .run(...(Object.values(r) as Value[]));
  }
  const q = documentsQuery("g1");
  return sqlite.prepare(q.sql).all(...(q.params as Value[])) as unknown as DocumentRow[];
};

describe("documents on the device", () => {
  it("lists the group's live documents newest first, leaving out removed and other groups' ones", () => {
    const rows = device([
      row({ id: "old", created_at: "2026-11-01T08:00:00.000000Z" }),
      row({ id: "new", created_at: "2026-11-20T08:00:00.000000Z", kind: "insurance" }),
      row({ id: "mid", created_at: "2026-11-10T08:00:00.000000Z", mime: "application/pdf" }),
      row({
        id: "gone",
        created_at: "2026-11-25T08:00:00.000000Z",
        deleted_at: "2026-11-26T08:00:00.000000Z",
      }),
      row({ id: "elsewhere", group_id: "g2", created_at: "2026-11-30T08:00:00.000000Z" }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["new", "mid", "old"]);
    expect(toDocuments(rows).map((d) => d.id)).toEqual(["new", "mid", "old"]);
  });

  it("reads a row's timestamps as ISO and a kind from a newer build as Other", () => {
    expect(toDocument(row())).toMatchObject({
      id: "d1",
      kind: "directive",
      createdAt: "2026-11-12T22:20:00.000Z",
    });
    expect(toDocument(row({ kind: "passport" }))?.kind).toBe("other");
  });

  it("skips a half-synced row and one whose file type this build can't open", () => {
    expect(toDocument(row({ group_id: null }))).toBeNull();
    expect(toDocument(row({ wrapped_key: null }))).toBeNull();
    expect(toDocument(row({ mime: "image/heic" }))).toBeNull();
  });
});
