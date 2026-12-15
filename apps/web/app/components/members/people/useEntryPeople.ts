import type { EntryPeople, EntryPeopleRead, OpenNeed, PeopledEntry } from "@caretook/data/domain";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { EntryNeedRow } from "~/lib/timeline/entryNeeds.sync";
import type { BuiltInRoleRow, GroupRoleRow } from "~/lib/timeline/groupRoles.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { readEntryPeople } from "@caretook/data/domain";
import { useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { entryMembersQuery, toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { needsQuery } from "~/lib/timeline/entryNeeds.sync";
import {
  groupRolesQuery,
  hiddenBuiltInsQuery,
  hiddenRolesOf,
  roleNamesOf,
  rolesOnEntry,
} from "~/lib/timeline/groupRoles.sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";
import { usePeopleNames } from "./usePeopleNames";

const NO_ROWS: EntryMemberRow[] = [];
const NO_NEEDS: EntryNeedRow[] = [];
const NO_MEMBERS: MemberRow[] = [];
const NO_GROUP_ROLES: GroupRoleRow[] = [];
const NO_BUILT_INS: BuiltInRoleRow[] = [];
const NO_ROLES: EntryPeople[] = [];
const NO_OPEN: OpenNeed[] = [];
const NONE_WITHOUT: EntryPeopleRead["openWithout"] = () => [];

/** An entry, as `EntryPeople` takes it: `details` parsed, `createdBy` null on a draft. */
export type EntryOfPeople = Omit<PeopledEntry, "createdBy"> & { id: string; createdBy: string | null };

/**
 * The group's members, live, and each person's name on screen. `fresh` once
 * the members are known: show no one before, so a member never flashes as
 * "Former member".
 */
export function useGroupPeople() {
  const { id: groupId } = useGroup();
  const mq = membersQuery(groupId);
  const { rows: members, fresh } = useLiveRows<MemberRow>(mq.sql, mq.params, NO_MEMBERS);
  return { members, fresh, ...usePeopleNames(members) };
}

export type { OpenNeed } from "@caretook/data/domain";

/**
 * The people on an entry, live, by role, with the group's members and each
 * person's name on screen. `withNeeds` also reads the roles it needs:
 * `needed` are those marked, by the role read (to show) and as stored (what a
 * claim may name). `open` are those nobody fills, one per role read (none
 * until the needs, the people and the members are all read, so a filled one
 * never flashes as open). `roleNames` are the group's own roles' names
 * (`roleText`): no one shows, and nothing open, until they're read too, so
 * a group's own role never flashes as "Role".
 * `groupRoles` are the rows of the roles this entry offers (`rolesOnEntry`:
 * the catalog and its own here-only ones), A to Z, hidden ones too; `hiddenRoles`
 * are the roles hidden in the group (`offeredRoles` leaves them out).
 * `ready` once the members, the group's roles, the hidden ones and the
 * entry's people are all read: a role step opened before would offer a
 * hidden role, or press a role for someone already on it.
 * `read` is all of it in one, for `PeopleSummary`.
 */
export function useEntryPeople({ id, kind, details, createdBy }: EntryOfPeople, withNeeds = false) {
  const { id: groupId } = useGroup();
  const { members, fresh: membersRead, meId, nameOf, nameOfMember } = useGroupPeople();
  const rq = groupRolesQuery(groupId);
  const groupRoles = useLiveRows<GroupRoleRow>(rq.sql, rq.params, NO_GROUP_ROLES);
  const roleNames = useMemo(() => roleNamesOf(groupRoles.rows), [groupRoles.rows]);
  // What the entry offers: the catalog and its own here-only roles, never another entry's.
  const entryRoles = useMemo(() => rolesOnEntry(groupRoles.rows, id), [groupRoles.rows, id]);
  const bq = hiddenBuiltInsQuery(groupId);
  const builtIns = useLiveRows<BuiltInRoleRow>(bq.sql, bq.params, NO_BUILT_INS);
  const hiddenRoles = useMemo(
    () => hiddenRolesOf(groupRoles.rows, builtIns.rows),
    [groupRoles.rows, builtIns.rows],
  );
  const fresh = membersRead && groupRoles.fresh && builtIns.fresh;
  const query = entryMembersQuery(id);
  const { rows, fresh: peopleRead } = useLiveRows<EntryMemberRow>(query.sql, query.params, NO_ROWS);
  // No entry has an empty id: nothing to read without `withNeeds`.
  const nq = needsQuery(withNeeds ? id : "");
  const { rows: needs, fresh: needsRead } = useLiveRows<EntryNeedRow>(nq.sql, nq.params, NO_NEEDS);
  const entry = useMemo(
    () => ({ kind, details, createdBy: createdBy ?? meId }),
    [kind, details, createdBy, meId],
  );
  const memberIds = useMemo(
    () => (membersRead ? new Set(members.map((m) => m.user_id)) : undefined),
    [members, membersRead],
  );
  const canNeed = withNeeds && needsRead;
  const openKnown = canNeed && fresh && peopleRead;
  const found = useMemo(
    () => readEntryPeople({ entry, links: rows.map(toEntryMemberLink), needs, memberIds, canNeed }),
    [entry, rows, needs, memberIds, canNeed],
  );
  const read = useMemo<EntryPeopleRead>(
    () => ({
      ...found,
      roles: fresh ? found.roles : NO_ROLES,
      open: openKnown ? found.open : NO_OPEN,
      openWithout: openKnown ? found.openWithout : NONE_WITHOUT,
    }),
    [found, fresh, openKnown],
  );
  const { roles, open, needed } = read;
  return {
    read,
    ready: fresh && peopleRead,
    rows,
    roles,
    needed,
    open,
    roleNames,
    groupRoles: entryRoles,
    hiddenRoles,
    members,
    meId,
    nameOf,
    nameOfMember,
  };
}
