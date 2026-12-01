import type { EntryMemberRole } from "@caretook/data/schema";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { ChipGroup } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** Add's role choice: a chip per role, which goes on to its picker. */
export function RoleChoice({
  id,
  roles,
  onPick,
}: {
  id: string;
  roles: readonly EntryMemberRole[];
  onPick: (role: EntryMemberRole) => void;
}) {
  const t = useText(entryMembersText);
  return (
    <div id={id} className="flex flex-wrap items-center gap-1.5">
      <ChipGroup
        label={t("add.roles")}
        actions={roles.map((role) => ({ id: role, label: t(`roles.${role}`), onPress: () => onPick(role) }))}
      />
    </div>
  );
}
