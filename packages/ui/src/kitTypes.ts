// The few data types the kit's looks draw on: the avatar and tag palette ids
// (the hue tokens' names) and how a matched stretch of text splits into parts.
// Written once, here. Pure and client-safe, with an entry of its own
// (`@caretook/ui/types`: no React, no styles), which the data package reads
// too: a new id needs an additive migration there (the `user` and `tag`
// checks list the ids), and an id must stay valid once stored.

/** The fixed avatar colors a person can pick from. */
export const AVATAR_COLORS = [
  "coral",
  "ochre",
  "moss",
  "fern",
  "jade",
  "sky",
  "blue",
  "violet",
  "orchid",
  "rose",
] as const;

/** The fixed avatar icons a person can pick from. */
export const AVATAR_ICONS = [
  "flower",
  "leaf",
  "tree",
  "sun",
  "moon",
  "star",
  "cloud",
  "mountain",
  "bird",
  "cat",
  "dog",
  "fish",
  "coffee",
  "music",
  "anchor",
  "feather",
] as const;

export type AvatarColor = (typeof AVATAR_COLORS)[number];
export type AvatarIcon = (typeof AVATAR_ICONS)[number];

/** A tag's color ids: the avatar colors, so chips share the avatars' tokens and contrast. */
export const TAG_COLORS = AVATAR_COLORS;
export type TagColor = (typeof TAG_COLORS)[number];

/** A matched stretch of text: `text.slice(start, end)`. */
export type HighlightRange = { start: number; end: number };

/** Split `text` into plain and matched parts, for rendering. */
export const highlightParts = (text: string, ranges: readonly HighlightRange[]) => {
  const parts: { text: string; match: boolean }[] = [];
  let at = 0;
  for (const r of ranges) {
    if (r.start > at) parts.push({ text: text.slice(at, r.start), match: false });
    parts.push({ text: text.slice(r.start, r.end), match: true });
    at = r.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), match: false });
  return parts;
};
