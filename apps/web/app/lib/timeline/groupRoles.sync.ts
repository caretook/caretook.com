import type { EntryRole, PeopledEntry } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { CreateResult, Refusal } from "../core/api";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { RoleNames } from "./entryMembersText";
import type { LocalQuery } from "./timeline.sync";

import { customRoleId, offeredRoles, readRole, rolesForEntry, takesCustomRoles } from "@caretook/data/domain";
import {
  ENTRY_MEMBER_ROLES,
  groupRoleAddZSchema,
  groupRoleId,
  roleKey,
  roleName,
} from "@caretook/data/schema";
import { and, eq } from "drizzle-orm";
import { invalid } from "../core/api";
import { useLiveQuery } from "../sync/index";
import { groupRoles } from "../sync/schema";
import { canWrite, forbidden, nowTimestamp } from "./timeline.sync";

// A care group's own roles on this device (`group_role`), so they're offered
// and added offline. Writes queue for upload, where groupRoleService checks
// them again (PUT adds; nothing changes or removes a row). A row's id is
// derived (`groupRoleId`), so two devices adding one name offline make one row.

export type GroupRoleRow = Filled<DeviceRow<typeof groupRoles, "id" | "name">, "name">;

/** The group's own roles, A to Z. */
export const groupRolesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, name FROM group_role WHERE group_id = ? AND name IS NOT NULL
        ORDER BY name COLLATE NOCASE, id`,
  params: [groupId],
});

// One array for every render: `useLiveQuery` treats a new `initial` as new loader data.
const NO_ROWS: GroupRoleRow[] = [];

/** The group's own roles, live (empty until they have synced). */
export function useGroupRoles(groupId: string): GroupRoleRow[] {
  const query = groupRolesQuery(groupId);
  return useLiveQuery<GroupRoleRow>(query.sql, query.params, NO_ROWS);
}

/** The group's own roles' names, by their row's id: what a role's words take (`roleText`). */
export const roleNamesOf = (rows: readonly GroupRoleRow[]): RoleNames =>
  new Map(rows.map((row) => [row.id.toLowerCase(), row.name]));

/**
 * Whether a role fits an entry, as the server decides it (entryRole's
 * `fitsEntry`): a built-in of its kind, or, on a note or an event, one of its
 * group's own whose row is on this device. Takes a transaction too, so a
 * write reads it with what it depends on. Whether a need fits is the caller's
 * (an event only).
 */
export const fitsEntry = async (
  db: Pick<SyncDb["drizzle"], "select">,
  entry: Omit<PeopledEntry, "createdBy"> & { groupId: string },
  role: EntryRole,
): Promise<boolean> => {
  const id = customRoleId(role);
  if (id === null) return rolesForEntry(entry).some((one) => one === role);
  if (!takesCustomRoles(entry.kind)) return false;
  const rows = await db
    .select({ id: groupRoles.id })
    .from(groupRoles)
    .where(and(eq(groupRoles.id, id), eq(groupRoles.groupId, entry.groupId.toLowerCase())));
  return rows.length > 0;
};

/** What a typed role name is: a role to pick, a built-in that doesn't fit the entry, or a new role. */
export type TypedRole =
  | { type: "builtIn"; role: EntryRole }
  | { type: "unfitting" }
  | { type: "group"; row: GroupRoleRow }
  | { type: "new"; name: string };

/**
 * What a name typed on an entry of `kind` is (pure). A built-in's label, in
 * the reader's language (`labelOf`), is that built-in as the kind reads it (an
 * event's With is Going), or doesn't fit when the kind doesn't offer it; then
 * one of the group's `roles`; else a new one, its name as it would be stored.
 * Case and spaces don't matter.
 */
export const groupRoleFor = (
  kind: string,
  name: string,
  roles: readonly GroupRoleRow[],
  labelOf: (role: EntryMemberRole) => string,
): TypedRole => {
  const key = roleKey(name);
  const builtIn = ENTRY_MEMBER_ROLES.find((role) => roleKey(labelOf(role)) === key);
  if (builtIn) {
    const role = readRole(kind, builtIn);
    const offered = offeredRoles({ kind }).some((one) => one === role);
    return offered ? { type: "builtIn", role } : { type: "unfitting" };
  }
  const row = roles.find((one) => roleKey(one.name) === key);
  return row ? { type: "group", row } : { type: "new", name: roleName(name) };
};

/**
 * Add a role to the group (writers). Idempotent: a name the group has, in any
 * case or spacing, changes nothing. Returns the row's id. Comparing the name
 * with the built-in ones is the caller's (`groupRoleFor`).
 */
export const addGroupRole = async (
  db: SyncDb,
  input: { groupId: string; name: string },
): Promise<CreateResult> => {
  if (!(await canWrite(db, input.groupId))) return forbidden as Refusal;
  const parsed = groupRoleAddZSchema.safeParse({ groupId: input.groupId, name: input.name });
  if (!parsed.success) return invalid("The role's name is invalid", parsed.error);
  const { groupId, name } = parsed.data;

  const id = groupRoleId(groupId, name);
  const now = nowTimestamp();
  const audit = { createdAt: now, updatedAt: now, createdBy: db.userId, updatedBy: db.userId };
  // Read and written together, so two quick taps make one row.
  await db.drizzle.transaction(async (tx) => {
    const there = await tx.select({ id: groupRoles.id }).from(groupRoles).where(eq(groupRoles.id, id));
    if (!there.length) await tx.insert(groupRoles).values({ id, groupId, name, ...audit });
  });
  return { ok: true, id };
};
