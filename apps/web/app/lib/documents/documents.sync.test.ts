import type { DocumentRow } from "./documents.sync";

import { DatabaseSync } from "node:sqlite";
import { FILE_NOTE_SUBJECTS } from "@caretook/data/domain";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { recipientDocuments, timelineEntries } from "../sync/schema";
import type { DeviceRow } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import {
  documentsQuery,
  ownerFilesQuery,
  removedDocumentsQuery,
  rowFilesQuery,
  toDocument,
  toDocuments,
  toRemovedDocuments,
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
  provider_id: null,
  medication_id: null,
  care_period_id: null,
  todo_id: null,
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
  sealed_as: null,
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
      ownerFilesQuery({ entryId: "e1" }),
    );
    expect(rows.map((r) => r.id)).toEqual(["new", "old"]);
    expect(toDocuments(rows).map((d) => [d.kind, d.owner])).toEqual([
      ["entry", { entryId: "e1" }],
      ["entry", { entryId: "e1" }],
    ]);
  });

  it("lists each record's own files, live and removed, and shows none of them on the profile", () => {
    const columns = {
      provider: "provider_id",
      medication: "medication_id",
      carePeriod: "care_period_id",
      todo: "todo_id",
    } as const;
    const gone = { deleted_at: "2026-11-20T08:00:00.000000Z" };
    // The same id in every table: only the column tells them apart.
    const rows = FILE_NOTE_SUBJECTS.flatMap((subject) => [
      row({ id: subject, kind: "note", [columns[subject]]: "x1" }),
      row({ id: `${subject}-gone`, kind: "note", [columns[subject]]: "x1", ...gone }),
      row({ id: `${subject}-other`, kind: "note", [columns[subject]]: "x2" }),
    ]);
    for (const subject of FILE_NOTE_SUBJECTS) {
      const owner = { noteOf: { subject, id: "x1" } };
      const found = toDocuments(device(rows, ownerFilesQuery(owner)));
      expect(found.map((d) => [d.id, d.owner])).toEqual([[subject, owner]]);
      expect(device(rows, removedDocumentsQuery("g1", owner)).map((r) => r.id)).toEqual([`${subject}-gone`]);
    }
    expect(device(rows)).toEqual([]);
    expect(device(rows, removedDocumentsQuery("g1", null))).toEqual([]);
  });

  it("finds the ready files on the group's live symptoms, vitals, doses and papers, and no other entry's", () => {
    const file = (id: string, entry: string, overrides: Partial<DocumentRow> = {}) =>
      row({ id, kind: "entry", entry_id: entry, ...overrides });
    const files = [
      file("a", "rash"),
      file("b", "bruise"),
      file("gone", "rash", { deleted_at: "2026-11-23T08:00:00.000000Z" }),
      file("pending", "rash", { state: "pending" }),
      file("p", "pulse"),
      file("z", "zinc"),
      file("s", "discharge"),
      file("c", "note"),
      file("d", "deleted"),
      file("e", "elsewhere", { group_id: "g2" }),
    ];
    const entry = (id: string, overrides: Partial<EntryRow> = {}): EntryRow => ({
      id,
      group_id: "g1",
      kind: "symptom",
      deleted_at: null,
      ...overrides,
    });
    const found = device(files, rowFilesQuery("g1"), [
      entry("rash"),
      entry("bruise"),
      entry("pulse", { kind: "vital" }),
      entry("zinc", { kind: "dose" }),
      entry("discharge", { kind: "paperwork" }),
      entry("note", { kind: "note" }),
      entry("deleted", { deleted_at: "2026-11-23T08:00:00.000000Z" }),
      entry("elsewhere", { group_id: "g2" }),
    ]);
    expect(found.map((r) => [r.id, r.entry_id]).sort()).toEqual([
      ["a", "rash"],
      ["b", "bruise"],
      ["p", "pulse"],
      ["s", "discharge"],
      ["z", "zinc"],
    ]);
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
      ownerFilesQuery({ entryId: "e1" }),
    );
    expect(toDocuments(onEntry).map((d) => d.disturbingReason)).toEqual(["Bruise on the arm"]);
  });

  it("skips a half-synced row and one whose file type this build can't open", () => {
    expect(toDocument(row({ group_id: null }))).toBeNull();
    expect(toDocument(row({ wrapped_key: null }))).toBeNull();
    expect(toDocument(row({ mime: "image/heic" }))).toBeNull();
  });

  it("lists the removed files of the profile, or of one entry, that are inside the 30 days and theirs to see", () => {
    const gone = (day: string) => ({ deleted_at: `2026-11-${day}T08:00:00.000000Z`, updated_by: "sam" });
    const now = Date.parse("2026-12-01T09:00:00.000Z");
    const rows = [
      row({ id: "live" }),
      row({ id: "older", ...gone("02") }),
      row({ id: "past", ...gone("01") }),
      row({ id: "admins", audience: "admins", ...gone("20") }),
      row({ id: "pending", state: "pending", ...gone("20") }),
      row({ id: "on", kind: "entry", entry_id: "e1", ...gone("20") }),
      row({ id: "other", kind: "entry", entry_id: "e2", ...gone("20") }),
      row({ id: "elsewhere", group_id: "g2", ...gone("20") }),
    ];
    const ids = (entryId: string | null, role: "owner" | "caretaker" = "owner") =>
      toRemovedDocuments(
        device(rows, removedDocumentsQuery("g1", entryId === null ? null : { entryId })),
        role,
        now,
      ).map((d) => d.id);
    expect(ids(null)).toEqual(["admins", "older"]);
    expect(ids(null, "caretaker")).toEqual(["older"]);
    expect(ids("e1")).toEqual(["on"]);
    const [first] = toRemovedDocuments(
      device(rows, removedDocumentsQuery("g1", { entryId: "e1" })),
      "owner",
      now,
    );
    expect(first).toMatchObject({ removedBy: "sam", removedAt: "2026-11-20T08:00:00.000Z" });
  });
});
