import type { EntryMemberRole } from "@caretook/data/schema";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { ChipGroup } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * Add's role choice: a chip per role, which goes on to its picker. With
 * `onNeeded` (an event whose needs show), a second row marks or unmarks each
 * role as Needed; the choice stays open, and both rows say what they do.
 */
export function RoleChoice({
  id,
  roles,
  onPick,
  needed,
  onNeeded,
}: {
  id: string;
  roles: readonly EntryMemberRole[];
  onPick: (role: EntryMemberRole) => void;
  /** The roles marked as needed, filled or not. */
  needed: ReadonlySet<string>;
  onNeeded?: (role: EntryMemberRole, needed: boolean) => void;
}) {
  const t = useText(entryMembersText);
  const row = "flex flex-wrap items-center gap-1.5";
  return (
    <div id={id} className="flex flex-col gap-1.5">
      <div className={row}>
        {onNeeded && <span className="text-muted text-sm">{t("add.roles")}</span>}
        <ChipGroup
          label={t("add.roles")}
          actions={roles.map((role) => ({
            id: role,
            label: t(`roles.${role}`),
            onPress: () => onPick(role),
          }))}
        />
      </div>
      {onNeeded && (
        <div className={row} data-needed-choice="">
          <span className="text-muted text-sm">{t("need.label")}</span>
          <ChipGroup
            label={t("need.label")}
            actions={roles.map((role) => ({
              id: role,
              label: t(`roles.${role}`),
              pressed: needed.has(role),
              onPress: () => onNeeded(role, !needed.has(role)),
            }))}
          />
        </div>
      )}
    </div>
  );
}
