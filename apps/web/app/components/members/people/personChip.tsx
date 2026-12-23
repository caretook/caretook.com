import type { EntryPerson } from "@caretook/data/domain";
import type { ListChip } from "~/components/ui";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { isHolding } from "@caretook/data/domain";
import { MemberAvatar } from "../MemberAvatar";
import { ContactIcon } from "./ContactMark";

/** Someone's chip: their avatar (a saved person's kind) and name, greyed for a former member, a deleted person or a blank name. */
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
    muted: !isHolding(person),
    leading:
      person.type === "contact" ? (
        <ContactIcon contact={person.contact} className="size-5" />
      ) : (
        <MemberAvatar userId={userId} name={member?.name ?? label} image={member?.image} size="xs" />
      ),
  };
};
