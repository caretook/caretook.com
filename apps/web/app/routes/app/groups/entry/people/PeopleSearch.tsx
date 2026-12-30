import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { useEntryPeople } from "~/components/members/people/useEntryPeople";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useMemo } from "react";
import { AssignBox } from "~/components/members/people/AssignBox";
import { useText } from "~/lib/i18n/useText";

/**
 * The search for the people on an entry: the shared assign box, with those
 * already on it too (picking one opens what they do). A pick is the caller's
 * (`onPerson`); a typed name as a new person is saved with their first role.
 */
export function PeopleSearch({
  people: { members },
  onPerson,
}: {
  people: Pick<ReturnType<typeof useEntryPeople>, "members">;
  onPerson: (who: AssignPick) => void;
}) {
  const t = useText(entryMembersText);
  const choices = useMemo(
    () => members.map((m) => ({ userId: m.user_id, name: m.name, role: m.role, image: m.image })),
    [members],
  );
  return <AssignBox label={t("sheet.search.label")} members={choices} onPick={onPerson} keepsDraft />;
}
