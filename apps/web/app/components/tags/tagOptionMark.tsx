import type { ReactNode } from "react";

import { TagSwatch } from "./TagSwatch";

/**
 * A filter sheet's mark for a Tag section's options (`FilterSheet`'s and a
 * list sheet's `optionIcon`): the tag's swatch in its color, an empty ring
 * for a tag with none; no mark in any other section.
 */
export const tagOptionMark =
  (sectionId: string, tags: readonly { id: string; color?: string | null }[]) =>
  (section: string, option: { id: string }): ReactNode =>
    section === sectionId ? (
      <TagSwatch color={tags.find((tag) => tag.id.toLowerCase() === option.id.toLowerCase())?.color} />
    ) : null;
