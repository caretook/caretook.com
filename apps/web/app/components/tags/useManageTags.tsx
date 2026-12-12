import type { ReactNode } from "react";
import type { TagTarget } from "@caretook/data/schema";
import type { MenuItem } from "~/components/ui";

import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { Tags } from "lucide-react";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useTagPicker } from "./useTagPicker";

/** A record Manage tags acts on, and who created it (`canTagRecord`: an Easy helper tags their own entries). */
export type ManagedRecord = { id: string; createdBy: string | null | undefined };

/**
 * "Manage tags" for an item's ⋯ menu, the same item everywhere: `item` opens
 * the tag picker sheet for the record (or for `records` together, a round's
 * doses: each toggle tags or untags every one), and is null for whoever
 * `canTagRecord` refuses on any of them (no item, no sheet). `sheet` is where
 * the picker renders (nothing while closed).
 */
export function useManageTags({
  target,
  label,
  ...which
}: {
  target: TagTarget;
  /** The record's name (or the records' together), for the picker's title. */
  label: string;
} & (
  | {
      recordId: string;
      /** Who created the record (`canTagRecord`: an Easy helper tags their own entries). */
      createdBy: string | null | undefined;
    }
  | { records: readonly ManagedRecord[] }
)): { item: MenuItem | null; sheet: ReactNode } {
  const group = useGroup();
  const t = useText(tagText);
  const picker = useTagPicker();
  const records = "records" in which ? which.records : [{ id: which.recordId, createdBy: which.createdBy }];
  const allowed =
    records.length > 0 &&
    records.every(({ createdBy }) => canTagRecord(group.role, { target, createdBy }, group.userId));
  return {
    item: allowed
      ? {
          id: "manage-tags",
          label: t("menu.manage"),
          icon: Tags,
          onAction: () => picker.ask({ target, recordIds: records.map((r) => r.id), label }),
        }
      : null,
    sheet: picker.sheet,
  };
}
