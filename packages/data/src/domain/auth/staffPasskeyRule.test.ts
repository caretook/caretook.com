import type { UserRoleName } from "../../constants/roles";

import { describe, expect, it } from "vitest";
import { USER_ROLE_NAMES } from "../../constants/roles";
import { staffPasskeyNeed } from "./staffPasskeyRule";

const STAFF: Record<UserRoleName, boolean> = { admin: true, support: true, member: false };

describe("staffPasskeyNeed", () => {
  it.each(USER_ROLE_NAMES)("asks staff only, whatever their passkeys: %s", (role) => {
    const staff = STAFF[role];
    expect(staffPasskeyNeed({ roleNames: [role] })).toBe(staff ? "add" : "none");
    expect(staffPasskeyNeed({ roleNames: [role], hasPasskey: false, passkeySignIn: false })).toBe(
      staff ? "add" : "none",
    );
    expect(staffPasskeyNeed({ roleNames: [role], hasPasskey: true, passkeySignIn: false })).toBe(
      staff ? "sign-in" : "none",
    );
    expect(staffPasskeyNeed({ roleNames: [role], hasPasskey: true, passkeySignIn: true })).toBe("none");
  });

  it("lets a passkey session through even if the facts say no passkey is left (removed since)", () => {
    expect(staffPasskeyNeed({ roleNames: ["admin"], hasPasskey: false, passkeySignIn: true })).toBe("none");
  });

  it("asks a staff member who is a member too", () => {
    expect(staffPasskeyNeed({ roleNames: ["member", "support"], hasPasskey: true })).toBe("sign-in");
  });
});
