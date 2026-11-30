import type { EntryPerson, PeopledEntry } from "@caretook/data/domain";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { peopleOf } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useCallback, useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { entryMembersQuery, toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";

const NO_ROWS: EntryMemberRow[] = [];
const NO_MEMBERS: MemberRow[] = [];

/** An entry, as `EntryPeople` takes it: `details` parsed, `createdBy` null on a draft. */
export type EntryOfPeople = Omit<PeopledEntry, "createdBy"> & { id: string; createdBy: string | null };

/**
 * The people on an entry, live, by role, with the group's members and each
 * person's name on screen. No one shows until the members are known, so a
 * member never flashes as "Former member".
 */
export function useEntryPeople({ id, kind, details, createdBy }: EntryOfPeople) {
  const { id: groupId, userId: meId } = useGroup();
  const t = useText(entryMembersText);
  const query = entryMembersQuery(id);
  const rows = useLiveQuery<EntryMemberRow>(query.sql, query.params, NO_ROWS);
  const mq = membersQuery(groupId);
  const { rows: members, fresh } = useLiveRows<MemberRow>(mq.sql, mq.params, NO_MEMBERS);
  const roles = useMemo(() => {
    if (!fresh) return [];
    const ids = new Set(members.map((m) => m.user_id));
    return peopleOf({ kind, details, createdBy: createdBy ?? meId }, rows.map(toEntryMemberLink), ids);
  }, [rows, members, fresh, kind, details, createdBy, meId]);

  const nameOfMember = useCallback(
    (userId: string) => {
      const name = members.find((m) => m.user_id === userId)?.name || t("person.unnamed");
      return userId === meId ? t("person.you", { name }) : name;
    },
    [members, meId, t],
  );
  const nameOf = (person: EntryPerson) => {
    switch (person.type) {
      case "member":
        return nameOfMember(person.userId);
      case "former":
        return t("person.former");
      case "name":
        return person.name;
      case "someone":
        return t("person.someone");
    }
  };
  return { rows, roles, members, meId, nameOf, nameOfMember };
}
