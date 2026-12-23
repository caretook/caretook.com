import type { MenuEntry } from "~/components/ui";
import type { GroupPerson } from "~/lib/providers/peopleList";
import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { memberAccess } from "../settings/groupSettings";

import { common, members, providers } from "@caretook/data/i18n";
import { BookUser, Ellipsis, LogOut, Pencil, UserMinus } from "lucide-react";
import { Menu } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { mayEditContact } from "~/lib/providers/contactAccess";
import { savedByGroup } from "~/lib/providers/peopleList";
import { PROVIDER_SHEET_STATE } from "~/lib/providers/providerSheetLink";
import { useMergeItem, useSeparateItems } from "./useMerge";
import { useEmergencyItem } from "../provider/useEmergencyPlace";

/**
 * The ⋯ on a member's page: Edit (their role and details), Edit saved details
 * for each contact the group saved of them (its own form), Manage tags, the
 * emergency choice, Merge with a saved person, Separate for each one merged, then Remove, or Leave on yours. Nothing to list, no ⋯.
 */
export function PersonActions({
  person,
  contacts,
  onEdit,
  manageTags,
  access,
  removing,
  onRemove,
}: {
  person: GroupPerson<LocalProvider>;
  contacts: readonly LocalProvider[];
  /** Null for whoever may not, or offline. */
  onEdit: (() => void) | null;
  manageTags: MenuEntry;
  /** What you may do to their membership; null offline (nothing). */
  access: ReturnType<typeof memberAccess> | null;
  removing: boolean;
  onRemove: () => void;
}) {
  const t = useText(providers);
  const tMembers = useText(members);
  const shared = useText(common);
  const { id: groupId, role, userId } = useGroup();
  const emergency = useEmergencyItem({
    id: contacts[0]?.id ?? person.id,
    groupId,
    name: person.name,
    memberId: person.id,
    type: "person",
    phones: person.share.phones ?? [],
  });
  const saved = savedByGroup(groupId, { id: person.id, contacts }).filter((contact) =>
    mayEditContact(role, userId, contact),
  );
  const merging = useMergeItem({ member: person });
  const separating = useSeparateItems(person.id, savedByGroup(groupId, { id: person.id, contacts }));
  const items: MenuEntry[] = [
    onEdit && { id: "edit", label: shared("actions.edit"), icon: Pencil, onAction: onEdit },
    ...saved.map((contact) => ({
      id: `saved-${contact.id}`,
      label: saved.length > 1 ? t("member.editSavedOf", { name: contact.name }) : t("member.editSaved"),
      icon: BookUser,
      href: appUrls.editProvider(groupId, contact.id),
      // Closing the sheet goes back here.
      state: PROVIDER_SHEET_STATE,
    })),
    manageTags,
    emergency,
    merging.item,
    ...separating,
    access?.remove && {
      id: "remove",
      label: tMembers("list.remove"),
      icon: UserMinus,
      tone: "danger" as const,
      isDisabled: removing,
      onAction: onRemove,
    },
    access?.leave && {
      id: "leave",
      label: tMembers("list.leave"),
      icon: LogOut,
      tone: "danger" as const,
      isDisabled: removing,
      onAction: onRemove,
    },
  ];
  if (!items.some(Boolean)) return null;
  return (
    <>
      <Menu
        label={t("page.actions", { name: person.name })}
        items={items}
        variant="ghost"
        size="sm"
        shape="square"
        className="shrink-0"
        data-person-actions=""
      >
        <Ellipsis className="size-5" aria-hidden="true" />
      </Menu>
      {merging.sheet}
    </>
  );
}
