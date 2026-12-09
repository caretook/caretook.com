import type { AuthUser } from "@caretook/data/permissions";
import type { ActionResult } from "~/lib/core/api";

import {
  GROUP_ROLES,
  GROUP_ROLE_NAMES,
  OWNERS,
  WRITERS,
  hasGroupRole,
  hasPermission,
  isManagerRole,
  isOwnerRole,
} from "@caretook/data/permissions";
import type { EasyTile, EasyTiles } from "@caretook/data/schema";

import { careGroupNameZSchema, careRecipientProfileZSchema, EASY_TILE_COUNT } from "@caretook/data/schema";
import { tileFromKey, tileKey } from "../../../../lib/assistant/easyTiles";
import { groupSettings, members } from "@caretook/data/i18n";
import { roleGroup } from "@caretook/data/labels/roles";
import { activeWords } from "~/lib/i18n/useWords";
import { textOf } from "~/lib/i18n/text";

// The pure parts of group settings (`./route.tsx`): who may
// edit what, and turning a submitted form into a valid change or field errors.

/**
 * Which parts of group settings a member with `role` may edit, by the same
 * permission map the server enforces (the server stays the authority).
 */
export const groupSettingsAccess = (groupId: string, role: string | null) => {
  const authUser: AuthUser = {
    id: "",
    roleNames: ["member"],
    groupRoles: role ? { [groupId]: role as GroupRoles[string] } : {},
  };
  return {
    renameGroup: hasPermission({
      authUser,
      schemaName: "careGroupSchema",
      permission: "update",
      target: { id: groupId },
    }),
    editRecipient: hasPermission({
      authUser,
      schemaName: "careRecipientSchema",
      permission: "update",
      target: { groupId },
    }),
  };
};

type GroupRoles = NonNullable<AuthUser["groupRoles"]>;

/**
 * What a member with `role` may do on the group's Symptoms page, by the role
 * sets the server checks (`symptomTypeService`; it stays the authority):
 * archive and unarchive for writers, replace (merge one symptom into
 * another) for owners. Anyone else sees the list only.
 * The role is the member's in `groupId`, the page's group.
 */
export const symptomCatalogAccess = (groupId: string, role: string | null | undefined) => ({
  archive: hasGroupRole(WRITERS, role),
  replace: hasGroupRole(OWNERS, role),
});

type Failure = Extract<ActionResult, { ok: false }>;
type Parsed<T> = { ok: true; data: T } | Failure;

/** The longest a group's name or zone field may be. */
const MAX_LENGTH = 120;

// The words below are read when a form is submitted, in the language in use then.
const errors = () => {
  const t = textOf(groupSettings);
  return {
    tooLong: t("details.errors.tooLong", { max: MAX_LENGTH }),
    enterName: t("details.errors.enterName"),
    chooseZone: t("details.errors.chooseZone"),
    checkName: t("details.errors.checkName"),
    checkZone: t("details.errors.checkZone"),
    chooseTileMode: t("details.errors.chooseTileMode"),
    pickFour: t("details.errors.pickFour"),
    pickDifferent: t("details.errors.pickDifferent"),
  };
};

/** What each field's error says (the schemas' own messages aren't written for people). */
const fieldMessage = (field: string, value: string) => {
  const say = errors();
  if (field === "name") return value.trim() ? say.tooLong : say.enterName;
  if (field === "timeZone") return say.chooseZone;
  return say.tooLong;
};

const failure = (
  issues: { path: PropertyKey[] }[],
  values: Record<string, string>,
  error: string,
): Failure => {
  const fields = [...new Set(issues.map((issue) => String(issue.path[0] ?? "")))];
  return {
    ok: false,
    error,
    issues: fields.map((path) => ({ path, message: fieldMessage(path, values[path] ?? "") })),
  };
};

/** A submitted group name: trimmed, or the name field's error. */
export const parseGroupName = (values: { name: string }): Parsed<{ name: string }> => {
  const parsed = careGroupNameZSchema.safeParse(values);
  if (parsed.success) return { ok: true, data: parsed.data };
  return failure(parsed.error.issues, values, errors().checkName);
};

/**
 * A submitted recipient time zone (group settings Details; the rest of the
 * recipient is edited on their profile). An empty zone keeps the stored one;
 * a zone the runtime doesn't know is a field error.
 */
export const parseRecipientTimeZone = (values: { timeZone: string }): Parsed<{ timeZone?: string }> => {
  const timeZone = values.timeZone.trim();
  if (!timeZone) return { ok: true, data: {} };
  const parsed = careRecipientProfileZSchema.pick({ timeZone: true }).safeParse({ timeZone });
  if (!parsed.success) return failure(parsed.error.issues, values, errors().checkZone);
  return { ok: true, data: parsed.data.timeZone ? { timeZone: parsed.data.timeZone } : {} };
};

/** The tiles card's form fields: one per picked tile, when picking four. */
export const tileFieldName = (index: number) => `tile${index}`;

/**
 * A submitted "Easy mode tiles" choice: learned from use, the fixed set,
 * or four different tiles (`custom`). Anything else is the card's error.
 */
export const parseEasyTilesChoice = (form: {
  mode: string;
  tiles: readonly string[];
}): Parsed<{ easyTiles: EasyTiles }> => {
  if (form.mode === "learned" || form.mode === "fixed")
    return { ok: true, data: { easyTiles: { mode: form.mode } } };
  const say = errors();
  if (form.mode !== "custom") return { ok: false, error: say.chooseTileMode, issues: [] };
  const tiles = form.tiles.map(tileFromKey);
  const picked = tiles.filter((tile): tile is EasyTile => !!tile);
  if (picked.length !== EASY_TILE_COUNT) return { ok: false, error: say.pickFour, issues: [] };
  if (new Set(picked.map(tileKey)).size !== EASY_TILE_COUNT)
    return { ok: false, error: say.pickDifferent, issues: [] };
  return { ok: true, data: { easyTiles: { mode: "custom", tiles: picked } } };
};

// ---------------------------------------------------------------------------
// Time zone
// ---------------------------------------------------------------------------

/** An IANA zone as people read it: "America/Los_Angeles" → "America/Los Angeles". */
export const timeZoneLabel = (zone: string) => zone.replaceAll("_", " ");

/**
 * The zones the time zone field offers: every zone the runtime supports,
 * sorted, plus `current` and `device` when the runtime's list leaves them out
 * ("UTC" often isn't in it). `supported` is for tests.
 */
export const timeZoneOptions = (
  current: string | null,
  device: string,
  supported: readonly string[] = supportedTimeZones(),
): string[] => {
  const zones = new Set(supported);
  if (current) zones.add(current);
  if (device) zones.add(device);
  return [...zones].sort((a, b) => a.localeCompare(b));
};

const supportedTimeZones = (): readonly string[] => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
};

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

/** Group roles, highest first: the order of the members list and of a role menu. */
export const MEMBER_ROLES = GROUP_ROLE_NAMES;
export type MemberRole = (typeof MEMBER_ROLES)[number];

const isMemberRole = (role: string | null): role is MemberRole =>
  MEMBER_ROLES.some((known) => known === role);

const roleInfo = (role: string | null) => GROUP_ROLES.find((known) => known.name === role);

/** A role picker's groups, in order: the regular roles, then "Easier to use" (`roleGroupName` words them). */
const ROLE_GROUP_IDS = Object.keys(roleGroup) as (keyof typeof roleGroup)[];

export type RoleGroup = { id: keyof typeof roleGroup; roles: MemberRole[] };

/**
 * The roles a picker offers, grouped (`<optgroup>`s): the regular ones,
 * then the easy roles under "Easier to use". Groups with none are left out;
 * roles keep the order given.
 */
export const roleGroups = (roles: readonly string[]): RoleGroup[] =>
  ROLE_GROUP_IDS.map((id) => ({
    id,
    roles: roles.filter((role): role is MemberRole => isMemberRole(role) && roleInfo(role)?.group === id),
  })).filter((group) => group.roles.length > 0);

/**
 * What the signed-in member may do to one member of the group, by the rules
 * the server enforces (it stays the authority):
 * - `roles`: the roles they may give this member, with the current one (empty:
 *   show the role as text). Owners and admins change roles; only an owner
 *   gives or takes the owner role.
 * - `remove`: owners and admins remove others; only an owner removes an owner.
 * - `leave`: anyone may leave. (The last owner is refused by the server, with
 *   a message saying why, as is the last owner's own demotion.)
 */
export const memberAccess = ({
  actorRole,
  memberRole,
  isSelf,
}: {
  actorRole: string | null;
  memberRole: string | null;
  isSelf: boolean;
}): { roles: MemberRole[]; remove: boolean; leave: boolean } => {
  const owner = isOwnerRole(actorRole);
  const manages = isManagerRole(actorRole) && (owner || !isOwnerRole(memberRole));
  return {
    roles: manages ? MEMBER_ROLES.filter((role) => owner || !isOwnerRole(role)) : [],
    remove: manages && !isSelf,
    leave: isSelf,
  };
};

/** Members by role (owners first), then by name; members without a name go last in their role. */
export const sortMembers = <T extends { role: string | null; name: string | null }>(members: T[]): T[] => {
  const rank = (role: string | null) => {
    const at = MEMBER_ROLES.findIndex((known) => known === role);
    return at < 0 ? MEMBER_ROLES.length : at;
  };
  return [...members].sort(
    (a, b) =>
      rank(a.role) - rank(b.role) ||
      Number(!a.name) - Number(!b.name) ||
      (a.name ?? "").localeCompare(b.name ?? ""),
  );
};

/** What a member is called on the page: their name, or "Member" until their profile has synced. */
export const memberName = (name: string | null, words = activeWords()) =>
  name?.trim() || words.of(members)("fallbackName");
