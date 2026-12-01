import type { EntryPerson } from "@caretook/data/domain";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { useCallback, useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useWords } from "~/lib/i18n/useWords";
import { memberText, personText } from "~/lib/timeline/entryMembersText";

/** Each person's name on screen, from the group's members (given: it reads nothing). */
export function usePeopleNames(members: readonly MemberRow[]) {
  const { userId: meId } = useGroup();
  const words = useWords();
  const reader = useMemo(
    () => ({ members: new Map(members.map((m) => [m.user_id, m.name])), meId }),
    [members, meId],
  );
  const nameOfMember = useCallback((userId: string) => memberText(userId, reader, words), [reader, words]);
  const nameOf = (person: EntryPerson) => personText(person, reader, words);
  return { meId, nameOf, nameOfMember };
}
