import type { HeldTag } from "~/lib/tags/heldTags";
import type { TagPicks } from "./TagPickerSheet";

import { useGroup } from "~/lib/app-shell/group";
import { holdOf, shownHeldTags } from "~/lib/tags/heldTags";
import { useGroupTags } from "./useTags";

const held = { ok: true } as const;

/**
 * The tags held for a record that isn't saved yet: how they show now, and the
 * picker's toggles over them. Nothing is written; each change gives `onHold`
 * the new list.
 */
export function useHeldPicks(picked: readonly HeldTag[], onHold: (tags: readonly HeldTag[]) => void) {
  const group = useGroup();
  const shown = shownHeldTags(picked, useGroupTags(group.id));
  const remove = (id: string) => onHold(shown.filter((tag) => tag.id !== id).map(holdOf));
  const hold = (tag: HeldTag) => onHold([...shown.map(holdOf), tag]);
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
  return { shown, remove, picks };
}
