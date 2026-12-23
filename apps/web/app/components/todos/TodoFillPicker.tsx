import type { AssignPick } from "~/lib/care-groups/assignOptions";

import { entryMembers } from "@caretook/data/i18n";
import { useMemo } from "react";
import { AssignBox } from "~/components/members/people/AssignBox";
import { useGroupPeople } from "~/components/members/people/useEntryPeople";
import { useText } from "~/lib/i18n/useText";

/**
 * "Fill it"'s picker on an open todo (`TodoClaim`): the shared assign box
 * (`AssignBox`). Loaded on the tap, with the members' query, so lists and the
 * app's first load carry neither. Nothing until the members are read. `onPick`
 * has the pick's name as the screen says it.
 */
export function TodoFillPicker({
  title,
  onPick,
  onClose,
}: {
  /** The todo's, for the picker's name. */
  title: string;
  onPick: (pick: AssignPick, name: string) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const t = useText(entryMembers);
  const { members, fresh, nameOfMember } = useGroupPeople();
  const choices = useMemo(
    () => members.map((m) => ({ userId: m.user_id, name: m.name, role: m.role, image: m.image })),
    [members],
  );
  if (!fresh) return null;
  const nameOf = (pick: AssignPick) =>
    "userId" in pick ? nameOfMember(pick.userId) : "contactId" in pick ? pick.name : pick.newPerson;
  return (
    <AssignBox
      label={t("add.find", { role: title })}
      members={choices}
      onPick={(pick) => onPick(pick, nameOf(pick))}
      onClose={onClose}
      focusOnMount
    />
  );
}
