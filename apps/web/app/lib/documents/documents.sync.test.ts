import type { DocumentRow } from "./documents.sync";

import { DatabaseSync } from "node:sqlite";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { recipientDocuments, timelineEntries } from "../sync/schema";
import type { DeviceRow } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import {
  documentsQuery,
  entryFilesQuery,
  symptomFileCountsQuery,
  toDocument,
  toDocuments,
} from "./documents.sync";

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
  disturbing_reason: null,
  audience: "everyone",
  deleted_at: null,
  created_at: "2026-11-12T22:20:00.000000Z",
  updated_at: "2026-11-12T22:20:00.000000Z",
  created_by: "u1",
  updated_by: "u1",
  ...overrides,
});

type EntryRow = Pick<DeviceRow<typeof timelineEntries>, "id" | "group_id" | "kind" | "deleted_at">;

const fill = (
  sqlite: DatabaseSync,
  table: typeof recipientDocuments | typeof timelineEntries,
  rows: object[],
) => {
  const { name, columns } = getTableConfig(table);
  sqlite.exec(`CREATE TABLE ${name} (${columns.map((c) => c.name).join(", ")})`);
  for (const r of rows) {
    const keys = Object.keys(r);
    sqlite
      .prepare(`INSERT INTO ${name} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`)
      .run(...(Object.values(r) as Value[]));
  }
};

const device = (rows: DocumentRow[], q: LocalQuery = documentsQuery("g1"), entries: EntryRow[] = []) => {
  const sqlite = new DatabaseSync(":memory:");
  fill(sqlite, recipientDocuments, rows);
  fill(sqlite, timelineEntries, entries);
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
      row({ id: "on-a-note", kind: "entry", entry_id: "e1", created_at: "2026-12-01T08:00:00.000000Z" }),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["new", "mid", "old"]);
    expect(toDocuments(rows).map((d) => d.id)).toEqual(["new", "mid", "old"]);
  });

  it("lists an entry's ready files newest first, not another entry's, a pending one or a removed one", () => {
    const file = (id: string, created: string, overrides: Partial<DocumentRow> = {}) =>
      row({ id, kind: "entry", entry_id: "e1", name: "Rash photo", created_at: created, ...overrides });
    const rows = device(
      [
        file("old", "2026-11-01T08:00:00.000000Z"),
        file("new", "2026-11-20T08:00:00.000000Z", { mime: "application/pdf" }),
        file("pending", "2026-11-21T08:00:00.000000Z", { state: "pending" }),
        file("gone", "2026-11-22T08:00:00.000000Z", { deleted_at: "2026-11-23T08:00:00.000000Z" }),
        file("other-entry", "2026-11-24T08:00:00.000000Z", { entry_id: "e2" }),
        row({ id: "profile", created_at: "2026-11-25T08:00:00.000000Z" }),
      ],
      entryFilesQuery("e1"),
    );
    expect(rows.map((r) => r.id)).toEqual(["new", "old"]);
    expect(toDocuments(rows).map((d) => [d.kind, d.entryId])).toEqual([
      ["entry", "e1"],
      ["entry", "e1"],
    ]);
  });

  it("counts a live symptom's files as its list shows them, and no other entry's", () => {
    const file = (id: string, entry: string, overrides: Partial<DocumentRow> = {}) =>
      row({ id, kind: "entry", entry_id: entry, ...overrides });
    const files = [
      file("a", "rash"),
      file("b", "rash", { mime: "application/pdf", preview_key: null, preview_bytes: null }),
      file("gone", "rash", { deleted_at: "2026-11-23T08:00:00.000000Z" }),
      file("pending", "rash", { state: "pending" }),
      file("newer-type", "rash", { mime: "video/mp4" }),
      file("no-name", "rash", { name: null }),
      file("empty-name", "rash", { name: "" }),
      file("no-key", "rash", { file_key: null }),
      file("no-wrapped-key", "rash", { wrapped_key: null }),
      file("no-bytes", "rash", { file_bytes: 0 }),
      file("unknown-size", "rash", { file_bytes: null }),
      file("c", "note"),
      file("d", "deleted"),
      file("e", "elsewhere", { group_id: "g2" }),
      file("f", "bruise", { state: "pending" }),
    ];
    const entry = (id: string, overrides: Partial<EntryRow> = {}): EntryRow => ({
      id,
      group_id: "g1",
      kind: "symptom",
      deleted_at: null,
      ...overrides,
    });
    const counts = device(files, symptomFileCountsQuery("g1"), [
      entry("rash"),
      entry("bruise"),
      entry("note", { kind: "note" }),
      entry("deleted", { deleted_at: "2026-11-23T08:00:00.000000Z" }),
      entry("elsewhere", { group_id: "g2" }),
    ]);
    const listed = toDocuments(device(files, entryFilesQuery("rash")));
    expect(listed).toHaveLength(2);
    expect(counts).toEqual([{ entry_id: "rash", files: listed.length }]);
  });

  it("reads a row's timestamps as ISO and a kind from a newer build as Other", () => {
    expect(toDocument(row())).toMatchObject({
      id: "d1",
      kind: "directive",
      createdAt: "2026-11-12T22:20:00.000Z",
    });
    expect(toDocument(row({ kind: "passport" }))?.kind).toBe("other");
  });

  it("reads a file's audience, and one from a newer build as the narrowest known", () => {
    expect(toDocument(row({ audience: "writers" }))?.audience).toBe("writers");
    expect(toDocument(row({ audience: "family" }))?.audience).toBe("admins");
  });

  it("reads a marked picture's reason, and an unmarked one as null", () => {
    expect(toDocument(row({ disturbing_reason: "Wound before cleaning" }))?.disturbingReason).toBe(
      "Wound before cleaning",
    );
    expect(toDocument(row())?.disturbingReason).toBeNull();
  });

  it("still lists marked files, on the profile and on an entry", () => {
    const marked = { disturbing_reason: "Bruise on the arm" };
    const profile = device([
      row({ id: "p", ...marked }),
      row({ id: "q", created_at: "2026-11-01T08:00:00.000000Z" }),
    ]);
    expect(toDocuments(profile).map((d) => [d.id, d.disturbingReason])).toEqual([
      ["p", "Bruise on the arm"],
      ["q", null],
    ]);
    const onEntry = device(
      [row({ id: "e", kind: "entry", entry_id: "e1", ...marked })],
      entryFilesQuery("e1"),
    );
    expect(toDocuments(onEntry).map((d) => d.disturbingReason)).toEqual(["Bruise on the arm"]);
  });

  it("skips a half-synced row and one whose file type this build can't open", () => {
    expect(toDocument(row({ group_id: null }))).toBeNull();
    expect(toDocument(row({ wrapped_key: null }))).toBeNull();
    expect(toDocument(row({ mime: "image/heic" }))).toBeNull();
  });
});
