import { role, roleChanges, roleDescription, roleInProse, roleSees } from "../i18n/en/labels/roles";

// Global (account-level) roles stored on the user row. Care group roles
// (below) live on group membership, not here.
// `admin` and `support` are Caretook staff; what each may do is decided in
// one place, db/schema/staffRules.ts. Neither grants any care data.
export const USER_ROLE_NAMES = ["admin", "support", "member"] as const;

export type UserRoleName = (typeof USER_ROLE_NAMES)[number];

/** The global roles that count as staff (what each may do: db/schema/admin/staffRules.ts). */
export const STAFF_ROLE_NAMES = ["admin", "support"] as const satisfies readonly UserRoleName[];
export type StaffRoleName = (typeof STAFF_ROLE_NAMES)[number];

/** Whether any of `roleNames` (an AuthUser's, or a session user's role) is a staff role. */
export const isStaff = (roleNames: readonly string[] | null | undefined) =>
  !!roleNames?.some((role) => STAFF_ROLE_NAMES.some((staff) => staff === role));

export const ROLES = [
  {
    name: "admin",
    description: "Caretook staff. Can manage every account, staff roles and settings.",
  },
  {
    name: "support",
    description: "Caretook support staff. Looks accounts up and helps with sign-in.",
  },
  {
    name: "member",
    description: "A caretaker using the app. Can manage their own account.",
  },
] as const satisfies readonly { name: UserRoleName; description: string }[];

// Care group roles, stored on care_group_member. They decide access to a
// group's data (see `group` in permissions). Global roles grant none of it:
// Caretook staff (`admin`) only see a group's data if they're a member.
// A member has exactly one. The two easy roles always get
// the easy view: an Easy helper logs care, an Easy viewer reads.
export const GROUP_ROLE_NAMES = [
  "owner",
  "admin",
  "caretaker",
  "viewer",
  "easy_helper",
  "easy_viewer",
] as const;

export type GroupRoleName = (typeof GROUP_ROLE_NAMES)[number];

/** Where the role picker lists a role: the four regular ones, then "Easier to use". */
export type GroupRoleGroup = "regular" | "easier";

/**
 * Each role's label and what it may do, in picker order, checked against
 * the permissions (docs/domain/care-groups.md). `description` is the short
 * line under a role picker; `sees` and `changes` are the longer words of
 * "What can each role do?". All of it is shown to the managers who pick a
 * role, never about a member: the easy roles' "who it's for" lives only
 * here, and the role's name says nothing about the person.
 */
export const GROUP_ROLES = [
  {
    name: "owner",
    label: role.owner,
    inProse: roleInProse.owner,
    group: "regular",
    description: roleDescription.owner,
    sees: roleSees.owner,
    changes: roleChanges.owner,
  },
  {
    name: "admin",
    label: role.admin,
    inProse: roleInProse.admin,
    group: "regular",
    description: roleDescription.admin,
    sees: roleSees.admin,
    changes: roleChanges.admin,
  },
  {
    name: "caretaker",
    label: role.caretaker,
    inProse: roleInProse.caretaker,
    group: "regular",
    description: roleDescription.caretaker,
    sees: roleSees.caretaker,
    changes: roleChanges.caretaker,
  },
  {
    name: "viewer",
    label: role.viewer,
    inProse: roleInProse.viewer,
    group: "regular",
    description: roleDescription.viewer,
    sees: roleSees.viewer,
    changes: roleChanges.viewer,
  },
  {
    name: "easy_helper",
    label: role.easy_helper,
    inProse: roleInProse.easy_helper,
    group: "easier",
    description: roleDescription.easy_helper,
    sees: roleSees.easy_helper,
    changes: roleChanges.easy_helper,
  },
  {
    name: "easy_viewer",
    label: role.easy_viewer,
    inProse: roleInProse.easy_viewer,
    group: "easier",
    description: roleDescription.easy_viewer,
    sees: roleSees.easy_viewer,
    changes: roleChanges.easy_viewer,
  },
] as const satisfies readonly {
  name: GroupRoleName;
  label: string;
  /** The role in a sentence, with its article ("an Easy helper"), as the emails say it. */
  inProse: string;
  group: GroupRoleGroup;
  description: string;
  /** What the role can see, in plain words. */
  sees: string;
  /** What the role can change, in plain words. */
  changes: string;
}[];

export const isGroupRoleName = (name: unknown): name is GroupRoleName =>
  GROUP_ROLE_NAMES.some((role) => role === name);

/** A role's label ("Easy helper"); an unknown role reads as it is. */
export const groupRoleLabel = (role: string): string =>
  GROUP_ROLES.find((r) => r.name === role)?.label ?? role;

/** A role in a sentence, with its article ("an Easy helper"); an unknown role reads as it is. */
export const groupRoleInProse = (role: string): string =>
  GROUP_ROLES.find((r) => r.name === role)?.inProse ?? role;

// ---------------------------------------------------------------------------
// What each role may do: the capability table is the one place that says it,
// and every role set below holds exactly the roles the table marks for its
// capability (roles.test.ts). Code checks a role against a set or a check,
// never against a role's name.
// ---------------------------------------------------------------------------

type GroupRoleCapabilities = {
  /** Change the group's setup and anyone's data. */
  write: boolean;
  /** Log care (entries, doses, Given all). */
  log: boolean;
  /** Only tick (and untick) a todo assigned to them; every other todo change is refused. */
  completeAssignedOnly: boolean;
  /** Manage the group's membership and invitations. */
  manage: boolean;
  /** Own the group: change owners, assistants and delete the group. */
  own: boolean;
  /** Always get the easy view. */
  easyView: boolean;
  /** May be offered on an invite link (a leaked link never makes an owner or admin). */
  linkInvitable: boolean;
  /** Staff may set it through Change role (making an owner is its own action, Make owner). */
  staffSettable: boolean;
};

const none: GroupRoleCapabilities = {
  write: false,
  log: false,
  completeAssignedOnly: false,
  manage: false,
  own: false,
  easyView: false,
  linkInvitable: false,
  staffSettable: false,
};

/** Every group role's capabilities, one row per role. */
export const GROUP_ROLE_CAPABILITIES = {
  owner: { ...none, write: true, log: true, manage: true, own: true },
  admin: { ...none, write: true, log: true, manage: true, staffSettable: true },
  caretaker: { ...none, write: true, log: true, linkInvitable: true, staffSettable: true },
  viewer: { ...none, completeAssignedOnly: true, linkInvitable: true, staffSettable: true },
  easy_helper: {
    ...none,
    log: true,
    completeAssignedOnly: true,
    easyView: true,
    linkInvitable: true,
    staffSettable: true,
  },
  easy_viewer: {
    ...none,
    completeAssignedOnly: true,
    easyView: true,
    linkInvitable: true,
    staffSettable: true,
  },
} as const satisfies Record<GroupRoleName, GroupRoleCapabilities>;

/** Roles that may manage a group's membership and invitations (`manage`). */
export const GROUP_MANAGER_ROLES = ["owner", "admin"] as const satisfies readonly GroupRoleName[];
/** Roles that own the group (`own`). */
export const OWNER_ROLES = ["owner"] as const satisfies readonly GroupRoleName[];
/** Change the group's setup and anyone's data (`write`). */
export const WRITER_ROLES = ["owner", "admin", "caretaker"] as const satisfies readonly GroupRoleName[];
/** Log care (`log`): the writers and an Easy helper (on their own entries only). */
export const LOGGER_ROLES = [...WRITER_ROLES, "easy_helper"] as const satisfies readonly GroupRoleName[];
/** The roles that always get the easy view (`easyView`). */
export const EASY_ROLE_NAMES = ["easy_helper", "easy_viewer"] as const satisfies readonly GroupRoleName[];
/**
 * The roles that may only tick (and untick) a todo assigned to them
 * (`completeAssignedOnly`): a viewer and both easy roles.
 */
export const TODO_COMPLETER_ROLES = [
  "viewer",
  ...EASY_ROLE_NAMES,
] as const satisfies readonly GroupRoleName[];

/** Whether `role` is one of `set` (false for null or a role this build doesn't know). */
export const hasGroupRole = (set: readonly GroupRoleName[], role: string | null | undefined): boolean =>
  !!role && set.some((r) => r === role);

export const isWriterRole = (role: string | null | undefined) => hasGroupRole(WRITER_ROLES, role);
export const isLoggerRole = (role: string | null | undefined) => hasGroupRole(LOGGER_ROLES, role);
export const isEasyRole = (role: string | null | undefined) => hasGroupRole(EASY_ROLE_NAMES, role);
export const isManagerRole = (role: string | null | undefined) => hasGroupRole(GROUP_MANAGER_ROLES, role);
export const isOwnerRole = (role: string | null | undefined) => hasGroupRole(OWNER_ROLES, role);
/** Whether `role` only completes the todos assigned to it (`TODO_COMPLETER_ROLES`). */
export const completesOnlyAssigned = (role: string | null | undefined) =>
  hasGroupRole(TODO_COMPLETER_ROLES, role);
/** A logger who isn't a writer (an Easy helper): they change only the entries they created. */
export const isOwnRowLogger = (role: string | null | undefined) => isLoggerRole(role) && !isWriterRole(role);
