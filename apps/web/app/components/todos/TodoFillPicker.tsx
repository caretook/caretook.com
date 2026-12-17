import type { Filler } from "~/components/members/people/fillRole";

import { PersonPicker } from "~/components/members/people/PersonPicker";
import { useGroupPeople } from "~/components/members/people/useEntryPeople";

const NO_ONE = [] as const;

/**
 * "Fill it"'s picker on an open todo (`TodoClaim`): the group's members, or a
 * typed name, as an event's roles pick them (`PersonPicker`). Loaded on the
 * tap, with the members' query, so lists and the app's first load carry
 * neither. Nothing until the members are read. `onPick` has the pick's name as the screen says it.
 */
export function TodoFillPicker({
  title,
  onPick,
  onClose,
}: {
  /** The todo's, for the picker's name. */
  title: string;
  onPick: (person: Filler, name: string) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const { members, fresh, meId, nameOfMember } = useGroupPeople();
  if (!fresh) return null;
  return (
    <PersonPicker
      roleName={title}
      members={members}
      meId={meId}
      there={NO_ONE}
      nameOfMember={nameOfMember}
      onPick={(person) => onPick(person, "userId" in person ? nameOfMember(person.userId) : person.name)}
      onClose={onClose}
    />
  );
}
