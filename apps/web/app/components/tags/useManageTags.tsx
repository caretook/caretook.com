import type { ReactNode } from "react";
import type { TagTarget } from "@caretook/data/schema";
import type { MenuItem } from "~/components/ui";

import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { Tags } from "lucide-react";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useTagPicker } from "./useTagPicker";

/**
 * "Manage tags" for an item's ⋯ menu, the same item everywhere: `item` opens
 * the tag picker sheet for the record, and is null for whoever
 * `canTagRecord` refuses (no item, no sheet). `sheet` is where the picker
 * renders (nothing while closed).
 */
export function useManageTags({
  target,
  recordId,
  label,
  createdBy,
}: {
  target: TagTarget;
  recordId: string;
  /** The record's name, for the picker's title. */
  label: string;
  /** Who created the record (`canTagRecord`: an Easy helper tags their own entries). */
  createdBy: string | null | undefined;
}): { item: MenuItem | null; sheet: ReactNode } {
  const group = useGroup();
  const t = useText(tagText);
  const picker = useTagPicker();
  const allowed = canTagRecord(group.role, { target, createdBy }, group.userId);
  return {
    item: allowed
      ? {
          id: "manage-tags",
          label: t("menu.manage"),
          icon: Tags,
          onAction: () => picker.ask({ target, recordId, label }),
        }
      : null,
    sheet: picker.sheet,
  };
}
