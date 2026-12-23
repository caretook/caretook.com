import type { EntryRole, PeopledEntry } from "@caretook/data/domain";
import type { EntryMemberRole, HideableBuiltInRole } from "@caretook/data/schema";
import type { ActionResult, CreateResult, Refusal } from "../core/api";
import type { Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow } from "../sync/schema";
import type { RoleNames } from "./entryMembersText";
import type { LocalQuery } from "./timeline.sync";

import {
  customRole,
  customRoleId,
  offeredRoles,
  readRole,
  rolesFor,
  rolesForEntry,
  takesCustomRoles,
} from "@caretook/data/domain";
import { isManagerRole } from "@caretook/data/permissions";
import {
  ENTRY_MEMBER_ROLES,
  GROUP_ROLE_LIMITS,
  HIDEABLE_BUILT_IN_ROLES,
  builtInRoleRowId,
  groupRoleAddZSchema,
  groupRoleId,
  hereOnlyRoleId,
  roleKey,
  roleName,
} from "@caretook/data/schema";
import { and, eq, isNull } from "drizzle-orm";
import { useMemo } from "react";
import { invalid, refuse } from "../core/api";
import { useLiveQuery } from "../sync/index";
import { groupRoles } from "../sync/schema";
import { roleText } from "./entryMembersText";
import { canWrite, forbidden, nowTimestamp, readRows } from "./timeline.sync";

// A care group's own roles on this device (`group_role`), so they're offered
// and added offline. Writes queue for upload, where groupRoleService checks
// them again (PUT adds, or stands for a hidden built-in; PATCH renames or hides;
// nothing removes a row). A row's id is derived (`groupRoleId`), so two devices
// adding one name offline make one row; a rename keeps it. A row with
// `builtin` set isn't a role: it only says whether that built-in is hidden in
// the group, so every role reader here skips it. A row with `entry_id` set
// is a role for that entry alone (here-only, `hereOnlyRoleId`): it names the
// role wherever it's held, but is offered, picked and fits only on its entry,
// and is never hidden or renamed.

/** A role of the group: the catalog's (`entry_id` null) or one entry's alone (here-only). */
export type GroupRoleRow = Filled<
  DeviceRow<typeof groupRoles, "id" | "name" | "hidden" | "entry_id">,
  "name" | "hidden"
>;

/** A row as the readers below take it: no `entry_id` is the catalog's. */
type RoleRowOf<Keys extends keyof GroupRoleRow> = Pick<GroupRoleRow, Keys> & { entry_id?: string | null };

/** Whether a row is the group's catalog's, not one entry's alone. */
const inCatalog = (row: { entry_id?: string | null }) => !row.entry_id;

/** Whether a row is `entryId`'s alone. */
const hereOnlyOn = (row: { entry_id?: string | null }, entryId: string) =>
  !!row.entry_id && row.entry_id.toLowerCase() === entryId.toLowerCase();

/**
 * The roles an entry offers and picks from (pure): the group's catalog and
 * that entry's here-only roles, in the order given; another entry's are left out.
 */
export const rolesOnEntry = <Row extends { entry_id?: string | null }>(
  rows: readonly Row[],
  entryId: string,
): Row[] => rows.filter((row) => inCatalog(row) || hereOnlyOn(row, entryId));

/** A built-in's row in the group: whether that built-in is hidden there. */
export type BuiltInRoleRow = Filled<
  DeviceRow<typeof groupRoles, "id" | "builtin" | "hidden">,
  "builtin" | "hidden"
>;

/**
 * The group's own roles, A to Z, hidden ones too (`hidden` 1), every entry's
 * here-only ones too (so a held one is named anywhere); never a built-in's row.
 */
export const groupRolesQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, name, IFNULL(hidden, 0) AS hidden, entry_id FROM group_role
        WHERE group_id = ? AND name IS NOT NULL AND builtin IS NULL
        ORDER BY name COLLATE NOCASE, id`,
  params: [groupId],
});

/** The group's built-ins' rows (one per built-in ever hidden there), shown again ones too. */
export const hiddenBuiltInsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, builtin, IFNULL(hidden, 0) AS hidden FROM group_role
        WHERE group_id = ? AND builtin IS NOT NULL ORDER BY builtin`,
  params: [groupId],
});

// One array for every render: `useLiveQuery` treats a new `initial` as new loader data.
const NO_ROWS: GroupRoleRow[] = [];

/** The group's own roles, live (empty until they have synced). */
export function useGroupRoles(groupId: string): GroupRoleRow[] {
  const query = groupRolesQuery(groupId);
  return useLiveQuery<GroupRoleRow>(query.sql, query.params, NO_ROWS);
}

const NO_BUILT_INS: BuiltInRoleRow[] = [];

const isHideable = (word: string): word is HideableBuiltInRole =>
  HIDEABLE_BUILT_IN_ROLES.some((one) => one === word);

/**
 * The roles hidden in the group (pure): `customRole(id)` for its catalog's,
 * the word for a built-in. A here-only role is never hidden, and a word this
 * build doesn't know is left out.
 */
export const hiddenRolesOf = (
  customRows: readonly RoleRowOf<"id" | "hidden">[],
  builtInRows: readonly BuiltInRoleRow[],
): ReadonlySet<EntryRole> => {
  const hidden = new Set<EntryRole>();
  for (const row of customRows) if (row.hidden && inCatalog(row)) hidden.add(customRole(row.id));
  for (const row of builtInRows) if (row.hidden && isHideable(row.builtin)) hidden.add(row.builtin);
  return hidden;
};

/** The roles hidden in the group, live (none until they have synced). */
export function useHiddenRoles(groupId: string): ReadonlySet<EntryRole> {
  const own = groupRolesQuery(groupId);
  const builtIns = hiddenBuiltInsQuery(groupId);
  const customRows = useLiveQuery<GroupRoleRow>(own.sql, own.params, NO_ROWS);
  const builtInRows = useLiveQuery<BuiltInRoleRow>(builtIns.sql, builtIns.params, NO_BUILT_INS);
  return useMemo(() => hiddenRolesOf(customRows, builtInRows), [customRows, builtInRows]);
}

/** The group's own roles' names, by their row's id: what a role's words take (`roleText`). */
export const roleNamesOf = (rows: readonly GroupRoleRow[]): RoleNames =>
  new Map(rows.map((row) => [row.id.toLowerCase(), row.name]));

/**
 * Whether a role fits an entry, as the server decides it (entryRole's
 * `fitsEntry`): a built-in of its kind, or, on an event, one of its
 * group's own whose row is on this device: the catalog's, or one for this
 * entry alone (another entry's here-only role never fits). Takes a
 * transaction too, so a write reads it with what it depends on. Whether a
 * need fits is the caller's (an event only).
 */
export const fitsEntry = async (
  db: Pick<SyncDb["drizzle"], "select">,
  entry: Omit<PeopledEntry, "createdBy"> & { id: string; groupId: string },
  role: EntryRole,
): Promise<boolean> => {
  const id = customRoleId(role);
  if (id === null) return rolesForEntry(entry).some((one) => one === role);
  if (!takesCustomRoles(entry.kind)) return false;
  const rows = await db
    .select({ id: groupRoles.id, entry_id: groupRoles.entryId })
    .from(groupRoles)
    .where(
      and(
        eq(groupRoles.id, id),
        eq(groupRoles.groupId, entry.groupId.toLowerCase()),
        isNull(groupRoles.builtin),
      ),
    );
  return rows.some((row) => inCatalog(row) || hereOnlyOn(row, entry.id));
};

/** What a typed role name is: a role to pick, a built-in that doesn't fit the entry, or a new role. */
export type TypedRole<Row = GroupRoleRow> =
  | { type: "builtIn"; role: EntryRole }
  | { type: "unfitting" }
  | { type: "group"; row: Row }
  | { type: "new"; name: string };

/**
 * What a name typed on an entry of `kind` is (pure). A built-in's label, in
 * the reader's language (`labelOf`), is that built-in as the kind reads it (an
 * event's With is no role), or doesn't fit when the kind doesn't offer it. Any
 * other name doesn't fit a kind the group's own roles don't fit (only an
 * event's do); on an event it's one of the group's catalog `roles` (a hidden
 * one too) by its name; then, given the group, the renamed role the name first made (its derived id is
 * taken); then, given `entryId`, that entry's here-only role by its name;
 * else a new one, its name as it would be stored. Another entry's here-only
 * roles, and with no `entryId` every one, are never picked. Case and spaces
 * don't matter.
 */
export const groupRoleFor = <Row extends RoleRowOf<"id" | "name">>(
  kind: string,
  name: string,
  roles: readonly Row[],
  labelOf: (role: EntryMemberRole) => string,
  groupId?: string,
  entryId?: string,
): TypedRole<Row> => {
  const key = roleKey(name);
  const builtIn = ENTRY_MEMBER_ROLES.find((role) => roleKey(labelOf(role)) === key);
  if (builtIn) {
    const role = readRole(kind, builtIn);
    const offered = rolesFor(kind).includes(builtIn) && offeredRoles({ kind }).some((one) => one === role);
    return offered ? { type: "builtIn", role } : { type: "unfitting" };
  }
  if (!takesCustomRoles(kind)) return { type: "unfitting" };
  const catalog = roles.filter(inCatalog);
  const derived = groupId === undefined ? undefined : groupRoleId(groupId, name);
  const row =
    catalog.find((one) => roleKey(one.name) === key) ??
    catalog.find((one) => one.id.toLowerCase() === derived) ??
    (entryId === undefined
      ? undefined
      : roles.find((one) => hereOnlyOn(one, entryId) && roleKey(one.name) === key));
  return row ? { type: "group", row } : { type: "new", name: roleName(name) };
};

/**
 * Add a role to the group (writers), or, with `entryId`, to that event
 * alone (here-only, under `hereOnlyRoleId`). Idempotent: a name the
 * group (or that entry) has, in any case or spacing, changes nothing.
 * Returns the row's id. Comparing the name with the built-in ones and the
 * catalog is the caller's (`groupRoleFor`).
 */
export const addGroupRole = async (
  db: SyncDb,
  input: { groupId: string; name: string; entryId?: string },
): Promise<CreateResult> => {
  if (!(await canWrite(db, input.groupId))) return forbidden as Refusal;
  const parsed = groupRoleAddZSchema.safeParse({
    groupId: input.groupId,
    name: input.name,
    entryId: input.entryId,
  });
  if (!parsed.success) return invalid("The role's name is invalid", parsed.error);
  const { groupId, name } = parsed.data;
  const entryId = parsed.data.entryId?.toLowerCase() ?? null;

  const id = entryId ? hereOnlyRoleId(groupId, entryId, name) : groupRoleId(groupId, name);
  const now = nowTimestamp();
  const audit = { createdAt: now, updatedAt: now, createdBy: db.userId, updatedBy: db.userId };
  // Read and written together, so two quick taps make one row.
  await db.drizzle.transaction(async (tx) => {
    const there = await tx.select({ id: groupRoles.id }).from(groupRoles).where(eq(groupRoles.id, id));
    if (!there.length) await tx.insert(groupRoles).values({ id, groupId, name, entryId, ...audit });
  });
  return { ok: true, id };
};

/** Whose role in a group a write goes by: the screen's group (`useGroup()`). */
export type RoleGroup = { id: string; role: string | null };

const roleGone = refuse("That role isn't on this device.");
const nameIssue = (message: string) => refuse(message, [{ path: "name", message }]);

/**
 * Rename one of the group's own roles (owners and admins; anyone else's call
 * writes nothing). The id stays, so every entry with it reads the new name.
 * Refused, with the reason a form shows: a blank or too long name, or one
 * another role of the group has (case and spaces don't matter), a built-in's
 * label in the reader's language (`labelOf`) included; a here-only role's
 * name isn't another role. A built-in's row and a here-only one can't be
 * renamed.
 */
export const renameGroupRole = async (
  db: SyncDb,
  group: RoleGroup,
  id: string,
  name: string,
  labelOf: (role: EntryMemberRole) => string,
): Promise<ActionResult> => {
  if (!isManagerRole(group.role)) return forbidden;
  const next = roleName(name);
  if (!next) return nameIssue("Give the role a name.");
  if (next.length > GROUP_ROLE_LIMITS.name)
    return nameIssue(`A role's name is at most ${GROUP_ROLE_LIMITS.name} characters.`);
  const key = roleKey(next);
  if (ENTRY_MEMBER_ROLES.some((role) => roleKey(labelOf(role)) === key))
    return nameIssue("That's the name of a built-in role.");

  const groupId = group.id.toLowerCase();
  const rows = (await readRows<GroupRoleRow>(db, groupRolesQuery(groupId))).filter(inCatalog);
  const row = rows.find((one) => one.id.toLowerCase() === id.toLowerCase());
  if (!row) return roleGone;
  if (rows.some((one) => one !== row && roleKey(one.name) === key))
    return nameIssue("The group already has a role with that name.");
  if (row.name === next) return { ok: true };
  await db.drizzle
    .update(groupRoles)
    .set({ name: next, updatedAt: nowTimestamp(), updatedBy: db.userId })
    .where(and(eq(groupRoles.id, row.id), eq(groupRoles.groupId, groupId), isNull(groupRoles.builtin)));
  return { ok: true };
};

/**
 * Hide or show a role in the group (owners and admins; anyone else's call
 * writes nothing): one of its catalog's (`customRole(id)`; a here-only one
 * is never hidden), or a hideable built-in
 * by its word, whose row is added the first time it's hidden
 * (`builtInRoleRowId`, read and written together, so hiding twice makes one
 * row). A hidden role stays on the entries that have it.
 */
export const setRoleHidden = async (
  db: SyncDb,
  group: RoleGroup,
  role: EntryRole,
  hidden: boolean,
): Promise<ActionResult> => {
  if (!isManagerRole(group.role)) return forbidden;
  const groupId = group.id.toLowerCase();
  const flag = hidden ? 1 : 0;
  const now = nowTimestamp();
  const custom = customRoleId(role);
  if (custom !== null) {
    const rows = (await readRows<GroupRoleRow>(db, groupRolesQuery(groupId))).filter(inCatalog);
    const row = rows.find((one) => one.id.toLowerCase() === custom.toLowerCase());
    if (!row) return roleGone;
    if (row.hidden === flag) return { ok: true };
    await db.drizzle
      .update(groupRoles)
      .set({ hidden: flag, updatedAt: now, updatedBy: db.userId })
      .where(and(eq(groupRoles.id, row.id), eq(groupRoles.groupId, groupId), isNull(groupRoles.builtin)));
    return { ok: true };
  }
  if (!isHideable(role)) return refuse("That role can't be archived.");

  const id = builtInRoleRowId(groupId, role);
  await db.drizzle.transaction(async (tx) => {
    const [there] = await tx
      .select({ hidden: groupRoles.hidden })
      .from(groupRoles)
      .where(and(eq(groupRoles.id, id), eq(groupRoles.groupId, groupId)));
    if (there) {
      if ((there.hidden ?? 0) !== flag)
        await tx
          .update(groupRoles)
          .set({ hidden: flag, updatedAt: now, updatedBy: db.userId })
          .where(eq(groupRoles.id, id));
      return;
    }
    // Shown with no row is how every built-in starts: nothing to write.
    if (!hidden) return;
    await tx.insert(groupRoles).values({
      id,
      groupId,
      name: roleText(role, undefined),
      hidden: flag,
      builtin: role,
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    });
  });
  return { ok: true };
};
