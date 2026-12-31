import { localDate } from "@caretook/data/domain";
import { keepFile } from "~/lib/native/platform";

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

/** Save `content` as a JSON file (`keepFile`): a download, or in the app the phone's own way. False when they closed it. */
export const saveJson = (name: string, content: unknown) =>
  keepFile(name, new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }));
