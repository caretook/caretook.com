import type { LocalProvider, PlanOwner } from "~/lib/providers/providers.sync";
import type { MenuEntry } from "~/components/ui";

import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { Tags } from "lucide-react";
import { useState } from "react";
import { TagPickerSheet, useGroupRecordTags } from "~/components/tags";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { tagsOfPerson } from "~/lib/providers/peopleList";
import { getSync } from "~/lib/sync";
import { createTag, tagRecord, untagRecord } from "~/lib/tags/tags.sync";

/**
 * A member's tags, which are their contacts': `tags` for the header, and
 * "Manage tags" with its sheet, as on every record (`useManageTags`). A tag
 * goes on the main contact (`mainId`, written with it by `planOwner` when nobody
 * saved them) and comes off every one that carries it.
 */
export function usePersonTags({
  name,
  contacts,
  mainId,
  planOwner,
}: {
  name: string;
  contacts: readonly LocalProvider[];
  mainId: string;
  planOwner: PlanOwner;
}) {
  const group = useGroup();
  const t = useText(tagText);
  const [open, setOpen] = useState(false);
  const byRecord = useGroupRecordTags(group.id, "provider");
  const tags = tagsOfPerson({ contacts }, byRecord);
  const put = async (tagId: string) => {
    const owner = await planOwner();
    return owner?.ok === false ? owner : tagRecord(getSync(), tagId, "provider", mainId, owner);
  };
  const takeOff = async (tagId: string) => {
    for (const { id } of contacts) {
      const res = await untagRecord(getSync(), tagId, "provider", id);
      if (!res.ok) return res;
    }
    return { ok: true } as const;
  };
  const allowed = canTagRecord(group.role, { target: "provider", createdBy: null }, group.userId);
  const item: MenuEntry = allowed && {
    id: "manage-tags",
    label: t("menu.manage"),
    icon: Tags,
    onAction: () => setOpen(true),
  };
  return {
    tags,
    item,
    sheet: open && (
      <TagPickerSheet
        label={name}
        picks={{
          on: new Set(tags.map((tag) => tag.id)),
          toggle: (tagId, checked) => (checked ? put(tagId) : takeOff(tagId)),
          add: async (typed) => {
            const made = await createTag(getSync(), group.id, typed);
            return made.ok ? put(made.id) : made;
          },
        }}
        onClose={() => setOpen(false)}
      />
    ),
  };
}
