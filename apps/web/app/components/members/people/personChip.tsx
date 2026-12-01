import type { EntryPerson } from "@caretook/data/domain";
import type { ListChip } from "~/components/ui";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { MemberAvatar } from "../MemberAvatar";

/** Someone's chip: their avatar and name, greyed for a former member or a blank name. */
export const personChip = (
  person: EntryPerson,
  label: string,
  members: readonly MemberRow[],
): Omit<ListChip, "removeLabel" | "onRemove"> => {
  const userId = "userId" in person ? person.userId : null;
  const member = members.find((m) => m.user_id === userId);
  return {
    id: person.linkIds[0] ?? userId ?? person.type,
    label,
    to: null,
    muted: person.type === "former" || person.type === "someone",
    leading: <MemberAvatar userId={userId} name={member?.name ?? label} image={member?.image} size="xs" />,
  };
};
