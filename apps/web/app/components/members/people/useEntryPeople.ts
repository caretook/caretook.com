import type { EntryPerson, PeopledEntry } from "@caretook/data/domain";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { peopleOf } from "@caretook/data/domain";
import { useCallback, useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { entryMembersQuery, toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { memberText, personText } from "~/lib/timeline/entryMembersText";
import { membersQuery } from "~/lib/timeline/timeline.sync";

const NO_ROWS: EntryMemberRow[] = [];
const NO_MEMBERS: MemberRow[] = [];

/** An entry, as `EntryPeople` takes it: `details` parsed, `createdBy` null on a draft. */
export type EntryOfPeople = Omit<PeopledEntry, "createdBy"> & { id: string; createdBy: string | null };

/**
 * The group's members, live, and each person's name on screen. `fresh` once
 * the members are known: show no one before, so a member never flashes as
 * "Former member".
 */
export function useGroupPeople() {
  const { id: groupId, userId: meId } = useGroup();
  const words = useWords();
  const mq = membersQuery(groupId);
  const { rows: members, fresh } = useLiveRows<MemberRow>(mq.sql, mq.params, NO_MEMBERS);
  const reader = useMemo(
    () => ({ members: new Map(members.map((m) => [m.user_id, m.name])), meId }),
    [members, meId],
  );
  const nameOfMember = useCallback((userId: string) => memberText(userId, reader, words), [reader, words]);
  const nameOf = (person: EntryPerson) => personText(person, reader, words);
  return { members, fresh, meId, nameOf, nameOfMember };
}

/** The people on an entry, live, by role, with the group's members and each person's name on screen. */
export function useEntryPeople({ id, kind, details, createdBy }: EntryOfPeople) {
  const { members, fresh, meId, nameOf, nameOfMember } = useGroupPeople();
  const query = entryMembersQuery(id);
  const rows = useLiveQuery<EntryMemberRow>(query.sql, query.params, NO_ROWS);
  const roles = useMemo(() => {
    if (!fresh) return [];
    const ids = new Set(members.map((m) => m.user_id));
    return peopleOf({ kind, details, createdBy: createdBy ?? meId }, rows.map(toEntryMemberLink), ids);
  }, [rows, members, fresh, kind, details, createdBy, meId]);
  return { rows, roles, members, meId, nameOf, nameOfMember };
}
