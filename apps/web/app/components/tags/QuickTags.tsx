import type { TagTarget } from "@caretook/data/schema";

import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { TagPlus } from "lucide-react";
import { useState } from "react";
import { Button, Message } from "~/components/ui";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { tagRecord, untagRecord } from "~/lib/tags/tags.sync";
import { TagChips } from "./TagChips";
import { useRecordTags } from "./useTags";
import { useTagPicker } from "./useTagPicker";

type QuickTag = { id: string; name: string; color?: string | null };

type QuickTagsProps = {
  target: TagTarget;
  recordId: string;
  /** The record's name, for the picker's title ("Tags: <label>"). */
  label: string;
  /** Who created the record (`canTagRecord`: an Easy helper tags their own entries). */
  createdBy: string | null | undefined;
  /** Chips before "+N" (rows pass 2); null shows them all (a record's page). */
  max: number | null;
  /**
   * The record's tags when the caller already has them (a list's one
   * `useGroupRecordTags` query); left out, it reads `useRecordTags` itself.
   */
  tags?: readonly QuickTag[];
  /** Chips only, whoever's looking (a deleted or unsaved record). */
  readOnly?: boolean;
  /**
   * `end`: right-aligned beside something on its left (the entry page's time line): every
   * row of chips to the right edge, and Add tag apart at the top row's right end, the chips
   * wrapping to its left, so it never moves as tags come and go.
   */
  align?: "start" | "end";
  className?: string;
};

/**
 * The one tag control on rows, pages and edit sheets: the record's
 * chips in color, and, for whoever may tag it (`canTagRecord`), an × on
 * each chip that untags it at once (recorded on Recent actions, "Removed
 * tag: <name>" with Undo, which re-tags it with the same derived link id) and an icon-only "Add tag"
 * (lucide `TagPlus`), the chips' last item (`TagChips`' `add`),
 * opening the picker (`useTagPicker`; its
 * Add-new only for `canCreateTag`). Every tap is its own local write, never
 * part of a form's Save. Anyone else sees the chips alone (nothing when
 * there are none). It sits above a row's stretched
 * open target (`relative z-10`), so its taps never open the record; it's
 * only as wide as its chips (`w-fit`), so a tap beside them still does.
 */
export function QuickTags(props: QuickTagsProps) {
  return props.tags ? <QuickTagsView {...props} tags={props.tags} /> : <OwnQuickTags {...props} />;
}

/** A page's or sheet's: the record's own live query. */
function OwnQuickTags(props: QuickTagsProps) {
  const tags = useRecordTags(props.target, props.recordId);
  return <QuickTagsView {...props} tags={tags} />;
}

function QuickTagsView({
  target,
  recordId,
  label,
  createdBy,
  max,
  tags,
  readOnly,
  align = "start",
  className = "",
}: QuickTagsProps & { tags: readonly QuickTag[] }) {
  const group = useGroup();
  const t = useText(tagText);
  const picker = useTagPicker();
  const [error, setError] = useState<string | null>(null);
  const editable = !readOnly && canTagRecord(group.role, { target, createdBy }, group.userId);
  if (!editable)
    return (
      <TagChips tags={tags} max={max} className={`${align === "end" ? "justify-end" : ""} ${className}`} />
    );

  const pick = () => picker.ask({ target, recordIds: [recordId], label });
  const remove = async (tag: QuickTag) => {
    setError(null);
    const db = getSync();
    const res = await untagRecord(db, tag.id, target, recordId);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    recordAction({
      groupId: group.id,
      label: t("chips.removed", { name: tag.name }),
      undo: () => tagRecord(db, tag.id, target, recordId),
      toastData: { "data-tag-removed": tag.id },
    });
  };
  const end = align === "end";
  const addButton = (
    <Button
      variant="ghost"
      size="xs"
      icon={TagPlus}
      label={t("chips.add")}
      onClick={pick}
      aria-haspopup="dialog"
      data-quick-tag-add=""
    />
  );
  const chips = (
    <TagChips
      tags={tags}
      max={max}
      onRemove={(tag) => void remove(tag)}
      onMore={pick}
      add={end ? undefined : addButton}
      className={end ? "min-w-0 flex-1 justify-end" : ""}
    />
  );
  return (
    <div className={`relative z-10 w-fit space-y-1 ${className}`} data-quick-tags="">
      {end ? (
        // 10px between the chips and Add tag, as in the wrap (B-1023), so a tap meant for one
        // doesn't hit the other.
        <div className="flex items-start justify-end gap-2.5">
          {chips}
          <div className="flex shrink-0">{addButton}</div>
        </div>
      ) : (
        chips
      )}
      {error && <Message tone="error">{error}</Message>}
      {picker.sheet}
    </div>
  );
}
