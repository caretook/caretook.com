import type { EntryPerson } from "@caretook/data/domain";
import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useMemo } from "react";
import { useText } from "~/lib/i18n/useText";
import { sayRole } from "~/lib/timeline/entryMembersText";
import { AssignBox } from "./AssignBox";

/** Who to put in a role: the shared assign box, without those who hold the role already. */
export function PersonPicker({
  roleName,
  members,
  there,
  onPick,
  onClose,
}: {
  /** Null for no role. */
  roleName: string | null;
  members: readonly MemberRow[];
  /** Who holds the role already. */
  there: readonly EntryPerson[];
  onPick: (person: AssignPick) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const t = useText(entryMembersText);
  const choices = useMemo(
    () => members.map((m) => ({ userId: m.user_id, name: m.name, role: m.role, image: m.image })),
    [members],
  );
  // Stored ones: the logger, who gives a dose by default, may be put there by name.
  const without = there.flatMap((person) => {
    if (!person.linkIds.length) return [];
    if (person.type === "member") return [person.userId];
    return person.type === "contact" ? [person.contactId] : [];
  });
  return (
    <AssignBox
      label={sayRole(t, "add.find", roleName)}
      members={choices}
      without={without}
      onPick={onPick}
      onClose={onClose}
      focusOnMount
      keepsDraft
    />
  );
}
