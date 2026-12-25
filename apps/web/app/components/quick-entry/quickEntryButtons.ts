import type { QuickEntrySize } from "./QuickEntryBox";

// The icons inside the box's border (suggestions, scan or file, microphone): one size, one row of places from
// the right edge, and the room the textarea leaves for them. The one place these numbers live.

/** The kit's button size for each size of box. */
export const BUTTON_SIZE = { md: "sm", lg: "md" } as const;

/** Where a button sits inside the box's border, by how many buttons are at its right. */
export const BUTTON_PLACE: Record<QuickEntrySize, readonly [string, string, string]> = {
  md: ["top-1.5 right-1.5", "top-1.5 right-12", "top-1.5 right-22.5"],
  lg: ["top-3 right-3", "top-3 right-16", "top-3 right-29"],
};

/** The textarea's right padding for this many buttons inside its border. */
export const BUTTON_ROOM: Record<QuickEntrySize, readonly [string, string, string, string]> = {
  md: ["", "pr-11", "pr-22", "pr-33"],
  lg: ["", "pr-16", "pr-30", "pr-44"],
};
