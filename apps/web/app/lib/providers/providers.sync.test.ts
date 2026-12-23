import type { ProviderRow } from "./providers.sync";

import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { PROVIDER_TYPES } from "@caretook/data/schema";
import {
  peopleHereQuery,
  placeHasPeopleRefusal,
  placeInUseRefusal,
  toProvider,
  toProviders,
} from "./providers.sync";

const row = (overrides: Partial<ProviderRow> = {}): ProviderRow => ({
  id: "p1",
  group_id: "g1",
  type: "clinician",
  name: "Dr. Example",
  specialty: "Cardiology",
  place_ids: "[]",
  member_user_id: null,
  emergency_rank: null,
  member_id: null,
  member_role: null,
  phones: JSON.stringify([{ label: "Office", number: "555 0100" }]),
  email: null,
  address: null,
  website: null,
  hours: null,
  status: "current",
  is_primary: 1,
  deleted_at: null,
  created_at: "2026-11-17T21:45:25.229000Z",
  updated_at: "2026-11-17T21:45:25.229000Z",
  created_by: "u1",
  updated_by: "u1",
  ...overrides,
});

describe("toProvider", () => {
  it("maps a synced row: phones from JSON, 1/0 as a boolean, ISO timestamps", () => {
    expect(toProvider(row())).toMatchObject({
      id: "p1",
      groupId: "g1",
      type: "clinician",
      phones: [{ label: "Office", number: "555 0100" }],
      isPrimary: true,
      status: "current",
      deletedAt: null,
      createdAt: "2026-11-17T21:45:25.229Z",
    });
    expect(toProvider(row({ is_primary: 0, deleted_at: "2026-11-18T08:00:00.000000Z" }))).toMatchObject({
      isPrimary: false,
      deletedAt: "2026-11-18T08:00:00.000Z",
    });
  });

  it("reads the places from their JSON list, and a malformed one as none", () => {
    expect(toProvider(row({ place_ids: '["w1","w2"]' }))?.placeIds).toEqual(["w1", "w2"]);
    expect(toProvider(row({ place_ids: "[" }))?.placeIds).toEqual([]);
  });

  it("treats malformed phones as none and an unknown status as current", () => {
    expect(toProvider(row({ phones: "{", status: "retired" }))).toMatchObject({
      phones: [],
      status: "current",
    });
  });

  it("skips rows this build can't show", () => {
    expect(
      toProviders([row(), row({ id: "p2", type: "dentist" }), row({ id: "p3", name: null })]),
    ).toHaveLength(1);
  });

  it("keeps and lists one of each kind", () => {
    const rows = PROVIDER_TYPES.map((type) => row({ id: type, type }));
    expect(toProviders(rows).map((p) => p.type)).toEqual([...PROVIDER_TYPES]);
  });

  it("keeps a deleted one whose name a delete scrubbed", () => {
    expect(toProvider(row({ name: "", deleted_at: "2026-11-18T08:00:00.000000Z" }))).toMatchObject({
      name: "",
      deletedAt: "2026-11-18T08:00:00.000Z",
    });
    expect(toProvider(row({ name: "" }))).toBeNull();
  });
});

describe("placeInUseRefusal", () => {
  const issue = {
    path: "type",
    message: "People are linked to this place. Move them to another place first.",
  };
  const refused = { ok: false, error: issue.message, issues: [issue] };

  it("refuses a place someone is at becoming a person, and a lab's place becoming a lab", () => {
    expect(placeInUseRefusal("clinician", ["clinician"])).toEqual(refused);
    expect(placeInUseRefusal("other", ["lab"])).toEqual(refused);
    expect(placeInUseRefusal("lab", ["clinician", "lab"])).toEqual(refused);
  });

  it("allows another kind of place, and one nobody is at", () => {
    expect(placeInUseRefusal("pharmacy", ["clinician", "lab"])).toBeNull();
    expect(placeInUseRefusal("lab", ["clinician"])).toBeNull();
    expect(placeInUseRefusal("clinician", [])).toBeNull();
  });
});

describe("peopleHereQuery", () => {
  it("reads only this place's live people in this group: primary, current, then past, each by name, with their live places", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      `CREATE TABLE provider (id TEXT, group_id TEXT, name TEXT, status TEXT, is_primary INTEGER, deleted_at TEXT, member_user_id TEXT);
       CREATE TABLE care_group_member (group_id TEXT, user_id TEXT, role TEXT);
       CREATE TABLE provider_place (group_id TEXT, provider_id TEXT, place_id TEXT)`,
    );
    const provider = db.prepare("INSERT INTO provider VALUES (?, ?, ?, ?, ?, ?, NULL)");
    const link = db.prepare("INSERT INTO provider_place VALUES (?, ?, ?)");
    const add = (
      id: string,
      name: string,
      places: string[],
      { group = "g1", status = "current", primary = 0, deleted = null as string | null } = {},
    ) => {
      provider.run(id, group, name, status, primary, deleted);
      for (const place of places) link.run(group, id, place);
    };
    const deleted = "2026-11-18T08:00:00.000000Z";
    add("w1", "Westside", []);
    add("w2", "Mercy", []);
    add("w3", "Closed", [], { deleted });
    add("past", "Dr. Abel", ["w1"], { status: "past" });
    add("later", "Dr. Young", ["w1", "w2", "w3"]);
    add("earlier", "dr. brook", ["w1"]);
    add("primary", "Dr. Zane", ["w1"], { primary: 1 });
    add("deleted", "Dr. Cole", ["w1"], { deleted });
    add("otherGroup", "Dr. Dean", ["w1"], { group: "g2" });
    add("otherPlace", "Dr. Ellis", ["w2"]);
    add("nowhere", "Dr. Ford", []);

    const { sql, params } = peopleHereQuery("g1", "w1");
    const rows = db.prepare(sql).all(...(params as string[]));
    expect(rows.map((r) => r.id)).toEqual(["primary", "earlier", "later", "past"]);
    expect(JSON.parse(rows[2]?.place_ids as string)).toEqual(["w1", "w2"]);
  });
});

describe("placeHasPeopleRefusal", () => {
  it("refuses deleting a place people are at, with the server's message", () => {
    expect(placeHasPeopleRefusal(2)).toEqual({
      ok: false,
      error: "People are linked to this place. Move them to another place, or delete them, first.",
      issues: [],
    });
    expect(placeHasPeopleRefusal(0)).toBeNull();
  });
});
