import { tagKey } from "@caretook/data/schema";
import { formString } from "../core/form";

// The tags picked on a form for a record that doesn't exist yet: held in the
// form, posted in one field, and written only once the record has saved
// (`saveHeldTags`), so a form that's cancelled leaves nothing behind. Pure.

/** A tag the group has, by id, or a new name, which becomes a tag only with the save. */
export type HeldTag = { id: string } | { name: string };

/** The form field they're posted in. */
export const HELD_TAGS_FIELD = "heldTags";

/** The field's text: "" for none, so an untouched form has nothing to discard. */
export const heldTagsText = (held: readonly HeldTag[]) => (held.length ? JSON.stringify(held) : "");

const isHeldTag = (value: unknown): value is HeldTag =>
  typeof value === "object" &&
  value !== null &&
  (("id" in value && typeof value.id === "string") || ("name" in value && typeof value.name === "string"));

/** The posted tags; text that isn't a list of them reads as none, and is logged. */
export const heldTagsFromForm = (form: FormData): HeldTag[] => {
  const text = formString(form, HELD_TAGS_FIELD);
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed) && parsed.every(isHeldTag)) return parsed;
    console.error("Held tags: the posted field isn't a list of tags");
  } catch {
    // Not the parser's error: it quotes the field, whose names are the group's.
    console.error("Held tags: the posted field isn't JSON");
  }
  return [];
};

type Known = { id: string; name: string; name_key: string; color: string | null };

/** A held tag as the form shows it; `isNew` is a name the group doesn't have yet. */
export type ShownHeldTag = Known & { isNew: boolean };

/**
 * The held tags as they are now: a stored one under its present name, gone
 * once it's deleted; a new name the group has got meanwhile as that tag. Each
 * once, in the order picked.
 */
export const shownHeldTags = (held: readonly HeldTag[], tags: readonly Known[]): ShownHeldTag[] => {
  const shown = new Map<string, ShownHeldTag>();
  for (const pick of held) {
    if ("id" in pick) {
      const tag = tags.find((t) => t.id === pick.id);
      if (tag) shown.set(tag.id, { ...tag, isNew: false });
      continue;
    }
    const key = tagKey(pick.name);
    const tag = tags.find((t) => t.name_key === key);
    if (tag) shown.set(tag.id, { ...tag, isNew: false });
    // Not a tag's id (a UUID), so it's never taken for one.
    else
      shown.set(`new:${key}`, { id: `new:${key}`, name: pick.name, name_key: key, color: null, isNew: true });
  }
  return [...shown.values()];
};

/** What to hold for a shown tag. */
export const holdOf = (tag: Pick<ShownHeldTag, "id" | "name" | "isNew">): HeldTag =>
  tag.isNew ? { name: tag.name } : { id: tag.id };
