import { localDate } from "@caretook/data/domain";

/** How long the saved file's URL stays: a browser may still be reading a large file after the click. */
const URL_KEPT_MS = 60_000;

/** The longest the group's name part of a file name goes, in characters (code points). */
const NAME_PART_MAX = 40;

/** A group's name as a file name part: lower case, other runs one dash, cut, no dash at the ends. */
const namePart = (name: string) => {
  const dashed = name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-");
  // By code points, so a character outside the basic plane is never cut in half.
  return [...dashed]
    .slice(0, NAME_PART_MAX)
    .join("")
    .replace(/^-+|-+$/g, "");
};

/** The file's name, for today on this device; a group's file adds the group's name (nothing left of it: the plain name). */
export const exportFileName = ({ groupName, now = new Date() }: { groupName?: string; now?: Date } = {}) => {
  const part = groupName === undefined ? "" : namePart(groupName);
  const day = localDate(now, Intl.DateTimeFormat().resolvedOptions().timeZone);
  return `caretook-export-${part ? `${part}-` : ""}${day}.json`;
};

/** Save `content` as a JSON file through the browser's download. */
export const saveJson = (name: string, content: unknown) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), URL_KEPT_MS);
};
