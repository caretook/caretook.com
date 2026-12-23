import { describe, expect, it } from "vitest";
import { entryMemberLinkZSchema, entryNeedZSchema } from "../schema";
import { seedRows as appointmentRows } from "./appointments";
import { DEV_FAMILY_ENTRY_MEMBERS, needRows, seedRows } from "./entryMembers";
import { SEED_ENTRIES, entryId } from "./timelineEntries";
import { openRoles, rolesForEntry } from "../../domain";

const USERS = new Map([
  ["member@example.com", "5d1c7a30-8e42-4b6f-9c05-1a2b3c4d5e01"],
  ["caretaker@example.com", "5d1c7a30-8e42-4b6f-9c05-1a2b3c4d5e02"],
  ["viewer@example.com", "5d1c7a30-8e42-4b6f-9c05-1a2b3c4d5e03"],
]);

const NOW = Date.UTC(2026, 10, 17, 20, 0);
const EVENTS = appointmentRows(NOW).flatMap((group) => group.rows);

describe("entry member seeds", () => {
  const rows = seedRows(USERS);

  it("are rows the service would accept, each with its own id", () => {
    expect(rows).toHaveLength(DEV_FAMILY_ENTRY_MEMBERS.length);
    for (const row of rows) expect(entryMemberLinkZSchema.safeParse(row).error).toBeUndefined();
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it("are on live entries, in roles that fit them", () => {
    for (const row of rows) {
      const entry = SEED_ENTRIES.find((_, i) => entryId(i) === row.entryId);
      const event = EVENTS.find((e) => e.id === row.entryId)?.content;
      expect(!!entry || !!event).toBe(true);
      expect(entry?.deleted).toBeFalsy();
      expect(event?.cancelledAt).toBeFalsy();
      expect(rolesForEntry((entry ?? event)!), row.entryId).toContain(row.role);
    }
  });

  it("need roles on the next two days' events, some filled and some still open", () => {
    const needs = needRows();
    for (const need of needs) expect(entryNeedZSchema.safeParse(need).error).toBeUndefined();
    expect(new Set(needs.map((n) => n.id)).size).toBe(needs.length);
    const soon = EVENTS.filter(
      ({ id, content }) =>
        needs.some((n) => n.entryId === id) && Date.parse(content.occurredAt) < NOW + 3 * 24 * 60 * 60 * 1000,
    );
    expect(soon.length).toBeGreaterThan(2);
    for (const { id, content } of soon) {
      const its = needs.filter((n) => n.entryId === id);
      const open = openRoles(
        { kind: content.kind, createdBy: USERS.get("member@example.com")! },
        its,
        rows
          .filter((r) => r.entryId === id)
          .map((r) => ({
            ...r,
            contact: r.contactId ? { name: "Bob Kowalski", type: "neighbor", memberId: null } : null,
          })),
      );
      expect(open.length, content.title ?? id).toBeGreaterThan(0);
      expect(open.length, content.title ?? id).toBeLessThan(its.length);
    }
  });

  it("leave out a member whose account isn't seeded", () => {
    expect(seedRows(new Map()).every((r) => r.name || r.contactId)).toBe(true);
  });
});
