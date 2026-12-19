import type { useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { Someone } from "./peopleList";

import { entryMembers as entryMembersText, groupPages } from "@caretook/data/i18n";
import { ENTRY_MEMBER_LIMITS } from "@caretook/data/schema";
import { useMemo, useState } from "react";
import { ComboBox } from "~/components/ui/combobox";
import { assigneeOptions, canAssignName, UNASSIGNED_OPTION } from "~/lib/care-groups/memberOptions";
import { useText } from "~/lib/i18n/useText";

/**
 * The search for the caretakers on an entry: the group's members, then what was
 * typed, as a person not in the group. A pick is the caller's (`onPerson`).
 */
export function PeopleSearch({
  people: { members, meId, nameOfMember },
  onPerson,
}: {
  people: Pick<ReturnType<typeof useEntryPeople>, "members" | "meId" | "nameOfMember">;
  onPerson: (who: Someone) => void;
}) {
  const t = useText(entryMembersText);
  const names = useText(groupPages);
  const [text, setText] = useState("");
  const typed = text.trim();

  const assignable = useMemo(() => members.map((m) => ({ userId: m.user_id, name: m.name })), [members]);
  const options = assigneeOptions(assignable, text, meId, names)
    .filter(({ id }) => id !== UNASSIGNED_OPTION)
    .map(({ id }) => ({ id, label: nameOfMember(id) }));
  const canType = canAssignName(assignable, text) && typed.length <= ENTRY_MEMBER_LIMITS.name;

  return (
    <ComboBox
      label={t("sheet.search.label")}
      placeholder={t("sheet.search.label")}
      options={options}
      inputValue={text}
      onInputChange={setText}
      onSelect={(userId) => {
        setText("");
        onPerson({ userId });
      }}
      {...(canType && {
        onCreate: (name: string) => {
          setText("");
          onPerson({ name });
        },
        createLabel: (name: string) => t("add.typed", { name }),
      })}
      emptyText={t("sheet.search.noMatch")}
    />
  );
}
