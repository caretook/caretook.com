import type { EntryRole } from "./groupRoles";

import { describe, expect, it } from "vitest";
import {
  ENTRY_MEMBER_ROLES,
  entryMemberId,
  entryMemberLinkZSchema,
  entryNeedId,
  entryNeedZSchema,
} from "../../db/schema";
import { ENTRY_DEFAULT_ROLES, readRole } from "./entryMembers";
import { customRole, customRoleId, isDefaultRole, isNoRole, toEntryRole } from "./groupRoles";

const ID = "5d0c1f5e-7c0b-5a55-9d7e-2f6a1b3c4d5e";
const MALFORMED = [
  "custom-",
  "custom-x",
  `custom:${ID}`,
  `custom-${ID.toUpperCase()}`,
  `CUSTOM-${ID}`,
  `custom-${ID}0`,
  ` custom-${ID}`,
  `custom-${ID}\n`,
  `custom-${ID.replaceAll("-", "")}`,
] as const;

describe("customRole", () => {
  it("is custom- and the row's id, in lowercase", () => {
    expect(customRole(ID)).toBe(`custom-${ID}`);
    expect(customRole(ID.toUpperCase())).toBe(`custom-${ID}`);
  });
});

describe("isNoRole", () => {
  it("is an event's Going, and its older With as it reads; not a note's With", () => {
    expect(isNoRole("going")).toBe(true);
    expect(isNoRole(readRole("event", "with"))).toBe(true);
    expect(isNoRole(readRole("note", "with"))).toBe(false);
    expect(isNoRole("driver")).toBe(false);
  });
});

describe("customRoleId", () => {
  it("is the id of a group's own role", () => {
    expect(customRoleId(customRole(ID))).toBe(ID);
  });

  it("is null for a built-in, and an id that's malformed or uppercase", () => {
    for (const role of ENTRY_MEMBER_ROLES) expect(customRoleId(role), role).toBeNull();
    for (const role of ["custom-", "custom-x", `custom-${ID.toUpperCase()}`] as const satisfies EntryRole[])
      expect(customRoleId(role), role).toBeNull();
  });
});

describe("toEntryRole", () => {
  it("takes every built-in and a group's own role, as they are", () => {
    for (const role of [...ENTRY_MEMBER_ROLES, customRole(ID)]) expect(toEntryRole(role)).toBe(role);
  });

  it("is null for anything else", () => {
    for (const stored of ["", "Going", "cook", "toString", "__proto__", ID, ...MALFORMED])
      expect(toEntryRole(stored), JSON.stringify(stored)).toBeNull();
  });
});

describe("isDefaultRole", () => {
  it("is so for Gave and Measured alone", () => {
    for (const role of [...ENTRY_MEMBER_ROLES, customRole(ID)])
      expect(isDefaultRole(role), role).toBe(role === "gave" || role === "measured");
    expect(ENTRY_DEFAULT_ROLES.every((role) => isDefaultRole(role))).toBe(true);
  });
});

describe("a group's own role, where a role is taken", () => {
  const place = { groupId: ID, entryId: ID };

  it("has derived ids of its own", () => {
    const other = customRole(ID.replace("5d", "6d"));
    expect(entryMemberId(ID, customRole(ID), ID)).not.toBe(entryMemberId(ID, other, ID));
    expect(entryNeedId(ID, customRole(ID))).not.toBe(entryNeedId(ID, other));
  });

  it("is taken by the zod shapes", () => {
    expect(entryMemberLinkZSchema.safeParse({ ...place, role: "going", name: "Judy" }).success).toBe(true);
    expect(entryNeedZSchema.safeParse({ ...place, role: "going" }).success).toBe(true);
    const role = customRole(ID);
    expect(entryMemberLinkZSchema.safeParse({ ...place, role, name: "Judy" }).success).toBe(true);
    expect(entryNeedZSchema.safeParse({ ...place, role }).success).toBe(true);
  });
});
