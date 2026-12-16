import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { firstLine } from "./liveEntry";

// An untitled note's title from its text, Google Docs style. Apart from
// liveEntry.ts, which the app's frame loads: the limits come with the schema.
// Unit-tested in web:unit.

/** The title a note's text gives it: its first line (`firstLine`), cut to a title's length. */
export const titleFromText = (text: string | null | undefined) =>
  firstLine(text).slice(0, TIMELINE_LIMITS.title).trim();

/**
 * The title an untitled note's text gives it now, Google Docs style, or null
 * to write none. The title follows the text while it has none, or while it's
 * the one the text gave it (`copied`: the last this page wrote, or saw), or
 * the one the text gives it now (another device's copy). Any other title was
 * typed by someone and is the note's own: copying stops (cleared, it starts
 * again). A typed title equal to the text's first line can't be told apart,
 * and keeps following it. An event is never named from its text. "" clears
 * the title: the text's start was deleted.
 */
export const copiedTitle = ({
  kind,
  title,
  copied,
  text,
}: {
  kind: string;
  title: string | null;
  copied: string | null;
  text: string;
}): string | null => {
  if (kind !== "note") return null;
  const now = title?.trim() ?? "";
  const next = titleFromText(text);
  if (now && now !== copied && now !== next) return null;
  return next === now ? null : next;
};
