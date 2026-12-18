import type { TagTarget } from "@caretook/data/schema";
import type { ReactNode } from "react";
import type { TagPickerTarget } from "./TagPickerSheet";

import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { TagPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, FormRow, Message } from "~/components/ui";
import { recordAction } from "~/lib/app-shell/recentActions";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { tagRecord, untagRecord } from "~/lib/tags/tags.sync";
import { TagChips } from "./TagChips";
import { useLoadedRecordTags, useRecordTags } from "./useTags";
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
   * The caller's own `useTagPicker`, whose sheet it renders: for a place that swaps this
   * control as its first tag comes or its last one goes, under the open picker.
   */
  picker?: { ask: (record: TagPickerTarget) => void };
  /** "row": a form's Tags row (`FormRow`): titled, "None" when empty, Add tag at its right edge. */
  look?: "row";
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
 * `look="row"` is a form's row instead, full width.
 */
export function QuickTags(props: QuickTagsProps) {
  if (props.tags) return <QuickTagsView {...props} tags={props.tags} />;
  return props.look === "row" ? <RowQuickTags {...props} /> : <OwnQuickTags {...props} />;
}

/** A page's or sheet's: the record's own live query. */
function OwnQuickTags(props: QuickTagsProps) {
  const tags = useRecordTags(props.target, props.recordId);
  return <QuickTagsView {...props} tags={tags} />;
}

/** A form's row: as `OwnQuickTags`, but knowing when the tags aren't read yet, so "None" never flashes. */
function RowQuickTags(props: QuickTagsProps) {
  const ids = useMemo(() => [props.recordId], [props.recordId]);
  const tags = useLoadedRecordTags(props.target, ids);
  return <QuickTagsView {...props} tags={tags ?? []} loading={!tags} />;
}

function QuickTagsView({
  target,
  recordId,
  label,
  createdBy,
  max,
  tags,
  readOnly,
  picker: given,
  look,
  loading,
  className = "",
}: QuickTagsProps & { tags: readonly QuickTag[]; loading?: boolean }) {
  const group = useGroup();
  const t = useText(tagText);
  const own = useTagPicker();
  const [error, setError] = useState<string | null>(null);
  const editable = !readOnly && canTagRecord(group.role, { target, createdBy }, group.userId);
  const row = (children: ReactNode, control?: ReactNode) => (
    <FormRow title={t("chips.label")} none={!loading && t("chips.none")} control={control}>
      {children}
    </FormRow>
  );
  if (!editable) {
    const chips = <TagChips tags={tags} max={max} className={className} />;
    return look === "row" ? row(tags.length > 0 && chips) : chips;
  }

  const pick = () => (given ?? own).ask({ target, recordIds: [recordId], label });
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
  const chips = (add?: ReactNode) => (
    <TagChips tags={tags} max={max} onRemove={(tag) => void remove(tag)} onMore={pick} add={add} />
  );
  const wrapper = look === "row" ? "space-y-1" : "relative z-10 w-fit space-y-1";
  return (
    <div className={`${wrapper} ${className}`} data-quick-tags="">
      {look === "row" ? row(tags.length > 0 && chips(), addButton) : chips(addButton)}
      {error && <Message tone="error">{error}</Message>}
      {own.sheet}
    </div>
  );
}
