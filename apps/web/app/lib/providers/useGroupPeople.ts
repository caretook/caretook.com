import type { MemberDetailRow } from "../care-groups/members.sync";
import type { ListedProvider } from "./providerDirectory";

import { useMemo } from "react";
import { useGroup } from "../app-shell/group";
import { memberDetailsQuery } from "../care-groups/members.sync";
import { useWords } from "../i18n/useWords";
import { useLiveQuery } from "../sync";
import { contactsInRows, groupPeople } from "./peopleList";

/** The group's members' rows, live, from the loader's `initial`. */
export const useMemberRows = (groupId: string, initial: MemberDetailRow[]) => {
  const query = memberDetailsQuery(groupId);
  return useLiveQuery<MemberDetailRow>(query.sql, query.params, initial);
};

/** The group's members as people, live, each with those of `contacts` linked to them. */
export function useGroupPeople<P extends ListedProvider>(
  groupId: string,
  initial: MemberDetailRow[],
  contacts: readonly P[],
) {
  const rows = useMemberRows(groupId, initial);
  const { userId } = useGroup();
  const words = useWords();
  return useMemo(() => groupPeople(rows, contacts, { userId, words }), [rows, contacts, userId, words]);
}

/** The same for a screen that reads no contacts itself: each linked one by its name, kind and specialty. */
export function useGroupPeopleAlone(groupId: string, initial: MemberDetailRow[]) {
  const rows = useMemberRows(groupId, initial);
  const { userId } = useGroup();
  const words = useWords();
  return useMemo(() => groupPeople(rows, contactsInRows(rows), { userId, words }), [rows, userId, words]);
}
