import type { EntryPerson } from "@caretook/data/domain";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText, groupPages } from "@caretook/data/i18n";
import { ENTRY_MEMBER_LIMITS } from "@caretook/data/schema";
import { useMemo, useState } from "react";
import { ComboBox } from "~/components/ui/combobox";
import { assigneeOptions, canAssignName, UNASSIGNED_OPTION } from "~/lib/care-groups/memberOptions";
import { useText } from "~/lib/i18n/useText";

/** Who to put in a role: the group's members who aren't in it yet, or the typed name. */
export function PersonPicker({
  roleName,
  members,
  meId,
  there,
  nameOfMember,
  onPick,
  onClose,
}: {
  roleName: string;
  members: readonly MemberRow[];
  meId: string;
  /** Who holds the role already. */
  there: readonly EntryPerson[];
  nameOfMember: (userId: string) => string;
  onPick: (person: { userId: string } | { name: string }) => void;
  onClose: (reason: "blur" | "escape") => void;
}) {
  const t = useText(entryMembersText);
  const names = useText(groupPages);
  const [text, setText] = useState("");
  const people = useMemo(() => members.map((m) => ({ userId: m.user_id, name: m.name })), [members]);
  const options = assigneeOptions(people, text, meId, names)
    .filter(
      ({ id }) =>
        id !== UNASSIGNED_OPTION &&
        !there.some((p) => p.type === "member" && p.linkIds.length > 0 && p.userId === id),
    )
    .map(({ id }) => ({ id, label: nameOfMember(id) }));
  const canType = canAssignName(people, text) && text.trim().length <= ENTRY_MEMBER_LIMITS.name;
  return (
    <ComboBox
      label={t("add.find", { role: roleName })}
      placeholder={t("add.placeholder")}
      options={options}
      inputValue={text}
      onInputChange={setText}
      onSelect={(userId) => onPick({ userId })}
      {...(canType && {
        onCreate: (name: string) => onPick({ name }),
        createLabel: (name: string) => t("add.typed", { name }),
      })}
      emptyText={text.trim() ? t("add.noMatch") : t("add.none")}
      onClose={onClose}
      focusOnMount
    />
  );
}
