import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { useState } from "react";
import { QuickTags, TagChips, useLoadedRecordTags, useTagPicker } from "~/components/tags";
import { useLostFocus } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";
import { EntrySection } from "./EntrySection";

/**
 * A stored note's, event's or lab results' Tags (`data-region="tags"`), in the
 * page's one section format. Closed, its line shows a row's chips (the first
 * two, then "+N"); open, every chip: for whoever may tag it (`canTagRecord`)
 * as the full control (`QuickTags`: × on a chip, Add tag), the user's exception
 * to "no inline add" (B-2579), beside the ⋯ menu's Manage tags. With no tags
 * they get "None" and Add tag on its right, as Files does; anyone else, no section.
 */
export function EntryTagsSection({
  entryId,
  createdBy,
  label,
}: {
  entryId: string;
  createdBy: string | null | undefined;
  /** The entry's name, for the picker's title. */
  label: string;
}) {
  const t = useText(tagText);
  const group = useGroup();
  const tags = useLoadedRecordTags("entry", [entryId]);
  // Here, not in the control: the first tag on, or the last one off, swaps the control under an open picker.
  const picker = useTagPicker();
  const editable = canTagRecord(group.role, { target: "entry", createdBy }, group.userId);
  // The first tag on, or the last off, swaps away the control used (Add tag, a chip's ×):
  // focus goes to the section's first control instead (its toggle, or the empty row's Add tag).
  const [hadTags, setHadTags] = useState<boolean>();
  const section = useLostFocus(hadTags !== undefined && hadTags !== !!tags?.length);
  // Nothing until the tags are read, so "None" never flashes before them.
  if (!tags || (!tags.length && !editable)) return null;

  const control = (
    <QuickTags
      target="entry"
      recordId={entryId}
      label={label}
      createdBy={createdBy}
      max={null}
      tags={tags}
      picker={picker}
    />
  );
  return (
    <>
      {/* The section's own clicks only, not the picker's (outside it). */}
      <div ref={section} onClickCapture={() => setHadTags(!!tags.length)}>
        <EntrySection
          region="tags"
          title={t("chips.label")}
          empty={!tags.length}
          showEmpty
          action={editable && control}
          summary={<TagChips tags={tags} max={ROW_CHIPS} inButton />}
        >
          {control}
        </EntrySection>
      </div>
      {picker.sheet}
    </>
  );
}
