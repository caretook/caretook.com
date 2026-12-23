import type { MenuEntry } from "~/components/ui";
import type { LocalProvider } from "~/lib/providers/providers.sync";

import { common, importText, providers } from "@caretook/data/i18n";
import { Copy, Ellipsis, Pencil } from "lucide-react";
import { useState } from "react";
import { Menu } from "~/components/ui";
import { useManageTags } from "~/components/tags";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { PROVIDER_SHEET_STATE } from "~/lib/providers/providerSheetLink";
import { CopyToGroup, useCopyTargets } from "./CopyToGroup";
import { useMergeItem } from "../person/useMerge";
import { useEmergencyItem } from "./useEmergencyPlace";

/**
 * The ⋯ on a provider's page, the shape of every `DetailHeader`'s: Edit (whoever
 * `mayEditContact` allows; the directory's sheet, which comes back here), Manage tags (whoever
 * `canTagRecord` allows), Add to or Remove from emergency contacts (owners and admins), Merge with a member (theirs too), then Copy to another group (when you write in
 * another group). Nothing to list, no ⋯. The header's tags are plain chips.
 * `onCopied` gets the copy's status line.
 */
export function ProviderActions({
  provider,
  groupName,
  onCopied,
  canEdit,
}: {
  provider: LocalProvider;
  /** Who saw the Edit button (`mayEditContact`). */
  canEdit: boolean;
  /** This group as the import sheet names it (the person, else the group). */
  groupName: string;
  onCopied: (message: string) => void;
}) {
  const t = useText(providers);
  const shared = useText(common);
  const copyText = useText(importText);
  const targets = useCopyTargets(provider);
  const [copying, setCopying] = useState(false);
  const manage = useManageTags({
    target: "provider",
    recordId: provider.id,
    label: provider.name,
    createdBy: provider.createdBy,
  });
  const emergency = useEmergencyItem(provider);
  const merging = useMergeItem({ contact: provider });
  const items: MenuEntry[] = [
    canEdit && {
      id: "edit",
      label: shared("actions.edit"),
      icon: Pencil,
      href: appUrls.editProvider(provider.groupId, provider.id),
      // Closing the sheet goes back here.
      state: PROVIDER_SHEET_STATE,
    },
    manage.item,
    emergency,
    merging.item,
    targets.length > 0 && {
      id: "copy",
      label: copyText("copy.action"),
      icon: Copy,
      onAction: () => setCopying(true),
    },
  ];

  return (
    <>
      {items.some(Boolean) && (
        <Menu
          label={t("page.actions", { name: provider.name })}
          items={items}
          variant="ghost"
          size="sm"
          shape="square"
          className="shrink-0"
          data-provider-actions=""
        >
          <Ellipsis className="size-5" aria-hidden="true" />
        </Menu>
      )}
      {manage.sheet}
      {merging.sheet}
      {targets.length > 0 && (
        <CopyToGroup
          provider={provider}
          groupName={groupName}
          targets={targets}
          open={copying}
          onClose={() => setCopying(false)}
          onResult={onCopied}
        />
      )}
    </>
  );
}
