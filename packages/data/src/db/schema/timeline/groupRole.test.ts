import { describe, expect, it } from "vitest";
import { customRole } from "../../../domain";
import { ENTRY_MEMBER_ROLES, entryMemberId, entryMemberLinkZSchema } from "./entryMember";
import { entryNeedId, entryNeedZSchema } from "./entryNeed";
import { GROUP_ROLE_LIMITS, groupRoleAddZSchema, groupRoleId, roleKey, roleName } from "./groupRole";

// A group's own roles: the name's folding, the derived id, and the shapes that
// take a role. Every name is made up.

const GROUP = "0b6f3f1c-4c2e-4d7a-9a51-6e2d8c1f7a10";
const OTHER = "0b6f3f1c-4c2e-4d7a-9a51-6e2d8c1f7a11";
const ENTRY = "2a7d4c1e-0f3b-4a86-8e5d-1b9c6f2e7d30";
const USER = "7e1f5b2a-6c3d-4e90-b8a1-4d2c9f0e6b51";

describe("a role's name", () => {
  it("is kept as typed, with single spaces", () => {
    expect(roleName("  Note \t Taker ")).toBe("Note Taker");
  });

  it("folds case and spaces, and nothing else", () => {
    expect(roleKey("  Note   Taker ")).toBe("note taker");
    expect(roleKey("note-taker")).not.toBe(roleKey("note taker"));
  });
});

describe("groupRoleId", () => {
  const id = groupRoleId(GROUP, "Note taker");

  it("is one version 5 UUID whatever the case and spaces", () => {
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(groupRoleId(GROUP, "  NOTE   taker ")).toBe(id);
    expect(groupRoleId(GROUP.toUpperCase(), "note taker")).toBe(id);
  });

  it("differs by group and by name", () => {
    expect(groupRoleId(OTHER, "Note taker")).not.toBe(id);
    expect(groupRoleId(GROUP, "Cook")).not.toBe(id);
  });
});

describe("groupRoleAddZSchema", () => {
  const parse = (input: object) => groupRoleAddZSchema.safeParse({ groupId: GROUP, ...input });

  it("takes a name, with the derived id or none", () => {
    expect(parse({ name: "  Note  taker " }).data).toEqual({ groupId: GROUP, name: "Note taker" });
    const id = groupRoleId(GROUP, "note taker");
    expect(parse({ id, name: "Note taker" }).success).toBe(true);
    expect(parse({ id: id.toUpperCase(), name: "Note taker" }).success).toBe(true);
  });

  it("refuses another id, a blank or long name, and other fields", () => {
    expect(parse({ id: ENTRY, name: "Cook" }).success).toBe(false);
    expect(parse({ name: "  " }).success).toBe(false);
    expect(parse({ name: "x".repeat(GROUP_ROLE_LIMITS.name) }).success).toBe(true);
    expect(parse({ name: "x".repeat(GROUP_ROLE_LIMITS.name + 1) }).success).toBe(false);
    expect(parse({ name: "Cook", createdBy: USER }).success).toBe(false);
  });
});

describe("the shapes that take a role", () => {
  const custom = customRole(groupRoleId(GROUP, "Cook"));
  const link = (role: unknown, id?: string) =>
    entryMemberLinkZSchema.safeParse({ id, groupId: GROUP, entryId: ENTRY, role, userId: USER }).success;
  const need = (role: unknown, id?: string) =>
    entryNeedZSchema.safeParse({ id, groupId: GROUP, entryId: ENTRY, role }).success;

  it("take a built-in and a group's own, with its derived id", () => {
    for (const role of [...ENTRY_MEMBER_ROLES, custom]) {
      expect(link(role, entryMemberId(ENTRY, role, USER)), role).toBe(true);
      expect(need(role, entryNeedId(ENTRY, role)), role).toBe(true);
    }
    expect(link(custom, entryMemberId(ENTRY, "driver", USER))).toBe(false);
    expect(need(custom, entryNeedId(ENTRY, "driver"))).toBe(false);
  });

  it("refuse an uppercase id, another word and anything that isn't text", () => {
    const bad = [custom.toUpperCase(), `custom-${OTHER.toUpperCase()}`, "custom-x", "custom-", `${custom}x`];
    for (const role of [...bad, `${custom}\n`, "cook", "", "toString", null, undefined, 1, [custom]]) {
      expect(link(role), String(role)).toBe(false);
      expect(need(role), String(role)).toBe(false);
    }
  });
});
