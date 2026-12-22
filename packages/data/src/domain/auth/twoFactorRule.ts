import type { AuthUser } from "../../permissions/types";

import { isManagerRole, isStaff } from "../../constants/roles";

// Who must have two-factor sign-in on: staff, and the owners and admins of
// any care group, from the date staff set. Pure and client-safe: the API's
// refusals and the app's notice ask it.

/**
 * - `none`: nothing is asked
 * - `grace`: it will be required, from a date still ahead
 * - `required`: manager and staff work waits until it's on
 */
export type TwoFactorRequirement = "none" | "grace" | "required";

/**
 * What two-factor asks of this account at `now`. `requiredFrom` is the
 * setting's ISO date-time (null: never required); the moment itself counts
 * as required. A passkey on the account meets it as an authenticator app
 * does (a2839): it is a second factor itself. An absent `twoFactorEnabled`
 * or `hasPasskey` reads as off.
 */
export const twoFactorRequirement = (
  {
    roleNames,
    groupRoles,
    twoFactorEnabled,
    hasPasskey,
  }: Pick<AuthUser, "roleNames" | "groupRoles" | "twoFactorEnabled" | "hasPasskey">,
  requiredFrom: string | null | undefined,
  now: Date,
): TwoFactorRequirement => {
  if (twoFactorEnabled || hasPasskey || !requiredFrom) return "none";
  const manages = Object.values(groupRoles ?? {}).some(isManagerRole);
  if (!manages && !isStaff(roleNames)) return "none";
  return now.getTime() < Date.parse(requiredFrom) ? "grace" : "required";
};
