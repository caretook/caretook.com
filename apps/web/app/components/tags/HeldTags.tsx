import type { TagTarget } from "@caretook/data/schema";
import type { SyntheticEvent } from "react";
import type { HeldTag } from "~/lib/tags/heldTags";
import type { TagPicks } from "./TagPickerSheet";

import { tags as tagText } from "@caretook/data/i18n";
import { canTagRecord } from "@caretook/data/schema";
import { useState } from "react";
import { FormRow } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { HELD_TAGS_FIELD, heldTagsText, holdOf, shownHeldTags } from "~/lib/tags/heldTags";
import { AddTagButton } from "./AddTagButton";
import { TagChips } from "./TagChips";
import { TagPickerSheet } from "./TagPickerSheet";
import { useGroupTags } from "./useTags";

const stop = (e: SyntheticEvent) => e.stopPropagation();
const held = { ok: true } as const;

/**
 * An add form's Tags row: `QuickTags`' `look="row"` for a record that isn't
 * saved yet. Its picks, new names included, are held here and posted in one
 * hidden field (which a sheet's "Discard changes?" reads); the route's action
 * writes them once the record has saved (`saveHeldTags`), so a cancelled form
 * leaves nothing behind. Taking a chip off is undone by picking it again: no
 * toast. Nothing for whoever couldn't tag the record once it's theirs
 * (`canTagRecord`). Give it a new `key` to start over.
 */
export function HeldTags({ target }: { target: TagTarget }) {
  const group = useGroup();
  const t = useText(tagText);
  const stored = useGroupTags(group.id);
  const [picked, setPicked] = useState<readonly HeldTag[]>([]);
  const [open, setOpen] = useState(false);
  if (!canTagRecord(group.role, { target, createdBy: group.userId }, group.userId)) return null;

  const shown = shownHeldTags(picked, stored);
  const remove = (id: string) => setPicked(shown.filter((tag) => tag.id !== id).map(holdOf));
  const hold = (tag: HeldTag) => setPicked([...shown.map(holdOf), tag]);
  const picks: TagPicks = {
    on: new Set(shown.map((tag) => tag.id)),
    added: shown.filter((tag) => tag.isNew),
    toggle: (id, checked) => {
      if (checked) hold({ id });
      else remove(id);
      return Promise.resolve(held);
    },
    add: (name) => {
      hold({ name });
      return Promise.resolve(held);
    },
  };
  const pick = () => setOpen(true);
  return (
    <div className="pt-2" data-held-tags="">
      <input type="hidden" name={HELD_TAGS_FIELD} value={heldTagsText(shown.map(holdOf))} />
      <FormRow title={t("chips.label")} none={t("chips.none")} control={<AddTagButton onClick={pick} />}>
        {shown.length > 0 && <TagChips tags={shown} max={null} onRemove={(tag) => remove(tag.id)} />}
      </FormRow>
      {open && (
        // The picker is a form of its own: React passes its events up to the form around this row,
        // whose save, checks and keys they aren't for.
        <div
          role="presentation"
          onSubmit={stop}
          onInput={stop}
          onChange={stop}
          onClick={stop}
          onKeyDown={stop}
        >
          <TagPickerSheet picks={picks} onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
