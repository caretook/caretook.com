import type { TagPicks } from "~/components/tags";
import type { DraftTags } from "./useDraftTags";

import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { useState } from "react";
import {
  QuickTags,
  TagChips,
  TagPickerSheet,
  useHeldPicks,
  useLoadedRecordTags,
  useRecordPicks,
} from "~/components/tags";
import { useLostFocus } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { ROW_CHIPS } from "~/lib/tags/tagPicker";
import { EntrySection } from "./EntrySection";

/** A to Z, as the stored tags are read, so no chip moves as a draft is saved. */
const byName = (a: { name_key: string }, b: { name_key: string }) => (a.name_key < b.name_key ? -1 : 1);

/**
 * A note's, event's, lab results' or paper's Tags (`data-region="tags"`), in the
 * page's one section format. Closed, its line shows a row's chips (the first
 * two, then "+N"); open, every chip: for whoever may tag it (`canTagRecord`)
 * as the full control (`QuickTags`: × on a chip, Add tag), the user's exception
 * to "no inline add" (B-2579), beside the ⋯ menu's Manage tags. With no tags
 * they get "None" and Add tag on its right, as Files does; anyone else, no section.
 * A draft's are the same, held (`draft`) until its first save; the picker stays
 * open through that save.
 */
export function EntryTagsSection({
  entryId,
  createdBy,
  label,
  stored,
  draft,
}: {
  entryId: string;
  createdBy: string | null | undefined;
  /** The entry's name, for the picker's title. */
  label: string;
  stored: boolean;
  /** The tags of an entry begun on this page; null for any other. */
  draft: DraftTags | null;
}) {
  const t = useText(tagText);
  const group = useGroup();
  const read = useLoadedRecordTags("entry", [entryId]);
  const held = useHeldPicks(draft?.held ?? [], (tags) => draft?.hold(tags));
  // The held tags show until the stored ones are read, so the chips never blink as the draft is saved.
  const [settled, setSettled] = useState(!draft);
  if (!settled && stored && (read?.length || !draft?.held.length)) setSettled(true);
  const holding = !settled;
  const tags = holding ? [...held.shown].sort(byName) : (read ?? (draft && []));
  // Here, not in the control: the first tag on, or the last one off, swaps the control under an open picker.
  const [picking, setPicking] = useState(false);
  const owner = stored ? createdBy : group.userId;
  const editable = canTagRecord(group.role, { target: "entry", createdBy: owner }, group.userId);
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
      createdBy={owner}
      max={null}
      tags={tags}
      picker={{ ask: () => setPicking(true) }}
      onRemove={holding ? held.remove : undefined}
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
      {picking && (
        <EntryTagPicker
          entryId={entryId}
          label={holding ? undefined : label}
          held={holding ? held.picks : null}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

/** The one picker for a draft's held tags and then, once it's saved, the stored entry's. */
function EntryTagPicker({
  entryId,
  label,
  held,
  onClose,
}: {
  entryId: string;
  label: string | undefined;
  held: TagPicks | null;
  onClose: () => void;
}) {
  const stored = useRecordPicks("entry", [entryId]);
  return <TagPickerSheet label={label} picks={held ?? stored} onClose={onClose} />;
}
