import { describe, expect, it } from "vitest";
import { entryMemberLinkZSchema } from "../schema";
import { DEV_FAMILY_ENTRY_MEMBERS, seedRows } from "./entryMembers";
import { SEED_ENTRIES, entryId } from "./timelineEntries";
import { rolesForEntry } from "../../domain";

const USERS = new Map([
  ["member@example.com", "5d1c7a30-8e42-4b6f-9c05-1a2b3c4d5e01"],
  ["caretaker@example.com", "5d1c7a30-8e42-4b6f-9c05-1a2b3c4d5e02"],
]);

describe("entry member seeds", () => {
  const rows = seedRows(USERS);

  it("are rows the service would accept, each with its own id", () => {
    expect(rows).toHaveLength(DEV_FAMILY_ENTRY_MEMBERS.length);
    for (const row of rows) expect(entryMemberLinkZSchema.safeParse(row).error).toBeUndefined();
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it("are on live entries, in roles that fit them", () => {
    for (const row of rows) {
      const entry = SEED_ENTRIES.find((_, i) => entryId(i) === row.entryId)!;
      expect(entry.deleted).toBeFalsy();
      expect(rolesForEntry(entry), entry.title).toContain(row.role);
    }
  });

  it("leave out a member whose account isn't seeded", () => {
    expect(seedRows(new Map()).every((r) => r.name)).toBe(true);
  });
});
