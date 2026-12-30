import type { StaffRoleName } from "../../../constants/roles";

import { z } from "zod";
import { isStaff } from "../../../constants/roles";

// What Caretook staff may do in /admin. Pure and client-safe: the
// API's `staffProcedure`, the services, `requireStaff` and the app's account
// menu all ask this module, and it's the only one that knows what the two
// staff roles (`admin`, `support`) are allowed. Neither grants any care data:
// group data is still decided by group membership alone (see PERMISSIONS). A
// problem report can show some, as its sender wrote or pictured it.

// Defined with the role names, where the pure domain can import them too
// (it imports no value from this folder).
export { STAFF_ROLE_NAMES, isStaff } from "../../../constants/roles";
export type { StaffRoleName } from "../../../constants/roles";

/** Roles staff can give an account through /admin and `pnpm admin:grant` (`member` removes staff access). */
export const ASSIGNABLE_ROLE_NAMES = ["admin", "support", "member"] as const;
export type AssignableRoleName = (typeof ASSIGNABLE_ROLE_NAMES)[number];

const BOTH = ["admin", "support"] as const satisfies readonly StaffRoleName[];
const ADMIN = ["admin"] as const satisfies readonly StaffRoleName[];

/** Each staff capability and the roles that have it. */
export const STAFF_CAPABILITIES = {
  /** Search accounts and open an account's page. */
  "users.read": BOTH,
  /** Resend verification, send a password reset, sign sessions out. */
  "users.help": BOTH,
  /** Disable and re-enable accounts. */
  "users.disable": ADMIN,
  /** Delete an account, and the records someone added. */
  "users.delete": ADMIN,
  /** Make someone support or admin, or remove their staff role. */
  "users.setRole": ADMIN,
  /** Raise, lower or reset one account's care group limit. */
  "users.limits": BOTH,
  /** Search care groups and open a group's page (never its care data). */
  "groups.read": BOTH,
  /** Owner recovery, role changes and removals in a group. */
  "groups.manage": ADMIN,
  /** Create and revoke access codes. */
  "accessCodes.write": BOTH,
  /** Set up a group with an owner invite. */
  "staffGroups.create": BOTH,
  /** Read and export the waitlist. */
  "waitlist.read": BOTH,
  /** Read the audit log. */
  "audit.read": BOTH,
  /** Read the app settings. */
  "settings.read": BOTH,
  /** Change the app settings. */
  "settings.write": ADMIN,
  /** List, open and change the problem reports people send, their pictures included. */
  "problemReports.handle": BOTH,
  /** List and open the apps that sign people in with Caretook (never their secret). */
  "apps.read": BOTH,
  /** Register and change an app, its logo and admins; rotate its secret; turn it off and on. */
  "apps.manage": ADMIN,
  /** Read the usage report: counts only, never one person's activity. */
  "usage.read": BOTH,
} as const satisfies Record<string, readonly StaffRoleName[]>;

export type StaffCapability = keyof typeof STAFF_CAPABILITIES;
export const STAFF_CAPABILITY_NAMES = Object.keys(STAFF_CAPABILITIES) as StaffCapability[];

/** Whether `roleNames` grant `capability`. */
export const staffCan = (roleNames: readonly string[] | null | undefined, capability: StaffCapability) => {
  const allowed: readonly string[] = STAFF_CAPABILITIES[capability];
  return !!roleNames?.some((role) => allowed.includes(role));
};

/** Every capability `roleNames` grant, in the table's order (what pages use to hide controls). */
export const staffCapabilities = (roleNames: readonly string[] | null | undefined) =>
  STAFF_CAPABILITY_NAMES.filter((capability) => staffCan(roleNames, capability));

export type StaffRefusal = "self" | "lastAdmin" | "unknownRole" | "unchanged" | "noPasskey";

/**
 * Why a staff role change is refused, or null when it may go ahead. Nobody
 * changes their own role, the last admin is never demoted, and only
 * `ASSIGNABLE_ROLE_NAMES` may be given. A staff role goes only to an account
 * that has a passkey; taking one away asks for none. `adminCount` counts current admins,
 * the target included.
 */
export const roleChangeRefusal = ({
  actorId,
  targetId,
  from,
  to,
  adminCount,
  hasPasskey,
}: {
  actorId: string | null;
  targetId: string;
  from: string;
  to: string;
  adminCount: number;
  hasPasskey: boolean;
}): StaffRefusal | null => {
  if (!ASSIGNABLE_ROLE_NAMES.some((r) => r === to)) return "unknownRole";
  if (actorId !== null && actorId === targetId) return "self";
  if (from === to) return "unchanged";
  if (from === "admin" && adminCount <= 1) return "lastAdmin";
  if (isStaff([to]) && !hasPasskey) return "noPasskey";
  return null;
};

/**
 * Why disabling an account is refused, or null when it may go ahead: not
 * yourself, and never the last admin. `adminCount` counts current (enabled)
 * admins, the target included.
 */
export const disableRefusal = ({
  actorId,
  targetId,
  targetRole,
  adminCount,
}: {
  actorId: string | null;
  targetId: string;
  targetRole: string;
  adminCount: number;
}): StaffRefusal | null => {
  if (actorId !== null && actorId === targetId) return "self";
  if (targetRole === "admin" && adminCount <= 1) return "lastAdmin";
  return null;
};

/** What staff are told when a guard refuses. */
export const STAFF_REFUSAL_MESSAGES: Record<StaffRefusal, string> = {
  self: "You can't do that to your own account.",
  lastAdmin: "There must always be at least one admin.",
  unknownRole: "That isn't a staff role.",
  unchanged: "They already have that role.",
  noPasskey: "They need a passkey first: ask them to add one in Account settings, Sign-in.",
};

/** The longest reason staff can give for a change. */
export const STAFF_REASON_MAX = 500;

/** The reason every changing staff action takes (1–500 characters, trimmed). */
export const staffReasonZSchema = z
  .string()
  .trim()
  .min(1, "Say why")
  .max(STAFF_REASON_MAX, `At most ${STAFF_REASON_MAX} characters`);
