import type { AuthUser } from "../../permissions/types";

import { isStaff } from "../../constants/roles";

// Staff (admin and support) open /admin and its API only from a session
// signed in with a passkey (B-3116, a2837): a stolen password and
// authenticator code aren't enough. In force from landing, no date (a2839).
// Pure and client-safe: the API's refusal, /admin's door and the Passkeys
// card ask it.

/**
 * - `none`: nothing is asked (not staff, or this session is a passkey's)
 * - `add`: staff with no passkey yet: add one in Account settings
 * - `sign-in`: staff with a passkey who signed in another way: sign in again with it
 */
export type StaffPasskeyNeed = "none" | "add" | "sign-in";

/** What /admin asks of this session. Absent facts read as no passkey and no passkey sign-in. */
export const staffPasskeyNeed = ({
  roleNames,
  hasPasskey,
  passkeySignIn,
}: Pick<AuthUser, "roleNames" | "hasPasskey" | "passkeySignIn">): StaffPasskeyNeed => {
  if (!isStaff(roleNames) || passkeySignIn) return "none";
  return hasPasskey ? "sign-in" : "add";
};
