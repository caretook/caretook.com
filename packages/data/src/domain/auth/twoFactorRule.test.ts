import type { GroupRoleName, UserRoleName } from "../../constants/roles";

import { describe, expect, it } from "vitest";
import { GROUP_ROLE_NAMES, USER_ROLE_NAMES } from "../../constants/roles";
import { twoFactorRequirement } from "./twoFactorRule";

const FROM = "2027-03-01T09:00:00Z";
const BEFORE = new Date("2027-03-01T08:59:59.999Z");
const AT = new Date(FROM);
const AFTER = new Date("2027-03-01T09:00:00.001Z");

const member = { roleNames: ["member"] as const };
const withRole = (role: GroupRoleName) => ({ ...member, groupRoles: { a: role } });

const GROUP_ROLES_REQUIRED: Record<GroupRoleName, boolean> = {
  owner: true,
  admin: true,
  caretaker: false,
  viewer: false,
  easy_helper: false,
  easy_viewer: false,
};
const ACCOUNT_ROLES_REQUIRED: Record<UserRoleName, boolean> = { admin: true, support: true, member: false };

describe("twoFactorRequirement", () => {
  it.each(GROUP_ROLE_NAMES)("asks a group's owners and admins only: %s", (role) => {
    const asked = GROUP_ROLES_REQUIRED[role];
    expect(twoFactorRequirement(withRole(role), FROM, BEFORE)).toBe(asked ? "grace" : "none");
    expect(twoFactorRequirement(withRole(role), FROM, AT)).toBe(asked ? "required" : "none");
    expect(twoFactorRequirement(withRole(role), FROM, AFTER)).toBe(asked ? "required" : "none");
  });

  it.each(USER_ROLE_NAMES)("asks staff, with no group at all: %s", (role) => {
    const asked = ACCOUNT_ROLES_REQUIRED[role];
    for (const groups of [{}, { groupRoles: {} }]) {
      const user = { roleNames: [role], ...groups };
      expect(twoFactorRequirement(user, FROM, BEFORE)).toBe(asked ? "grace" : "none");
      expect(twoFactorRequirement(user, FROM, AT)).toBe(asked ? "required" : "none");
      expect(twoFactorRequirement(user, FROM, AFTER)).toBe(asked ? "required" : "none");
    }
  });

  it("asks whoever manages any of several groups, wherever it comes in the list", () => {
    const groups = (...roles: GroupRoleName[]) => ({
      ...member,
      groupRoles: Object.fromEntries(roles.map((role, i) => [`group-${i}`, role])),
    });
    expect(twoFactorRequirement(groups("viewer", "caretaker", "admin"), FROM, AFTER)).toBe("required");
    expect(twoFactorRequirement(groups("owner", "viewer"), FROM, AFTER)).toBe("required");
    expect(twoFactorRequirement(groups("viewer", "caretaker", "easy_helper"), FROM, AFTER)).toBe("none");
  });

  it("asks staff who only care in their groups", () => {
    const user = { roleNames: ["support"] as const, groupRoles: { a: "caretaker" } as const };
    expect(twoFactorRequirement(user, FROM, AFTER)).toBe("required");
  });

  it("asks nothing once two-factor is on; absent reads as off", () => {
    for (const user of [withRole("owner"), { roleNames: ["admin"] as const }]) {
      for (const now of [BEFORE, AT, AFTER]) {
        expect(twoFactorRequirement({ ...user, twoFactorEnabled: true }, FROM, now)).toBe("none");
        const off = twoFactorRequirement({ ...user, twoFactorEnabled: false }, FROM, now);
        expect(off).toBe(now === BEFORE ? "grace" : "required");
        expect(twoFactorRequirement(user, FROM, now)).toBe(off);
      }
    }
  });

  it("asks nothing of anyone while there's no date", () => {
    for (const role of GROUP_ROLE_NAMES)
      expect(twoFactorRequirement(withRole(role), null, AFTER)).toBe("none");
    for (const role of USER_ROLE_NAMES)
      expect(twoFactorRequirement({ roleNames: [role] }, null, AFTER)).toBe("none");
  });

  it("reads the date's offset", () => {
    const from = "2027-03-01T04:00:00-05:00";
    expect(twoFactorRequirement(withRole("owner"), from, BEFORE)).toBe("grace");
    expect(twoFactorRequirement(withRole("owner"), from, AT)).toBe("required");
  });

  it("is met by a passkey on the account, as by an authenticator app", () => {
    for (const user of [withRole("owner"), { roleNames: ["admin"] as const }]) {
      expect(twoFactorRequirement({ ...user, hasPasskey: true }, FROM, AFTER)).toBe("none");
      expect(twoFactorRequirement({ ...user, hasPasskey: false }, FROM, AFTER)).toBe("required");
    }
  });
});
