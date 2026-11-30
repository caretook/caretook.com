import { localDate } from "@caretook/data/domain";

/** How long the saved file's URL stays: a browser may still be reading a large file after the click. */
const URL_KEPT_MS = 60_000;

/** The file's name, for today on this device. */
export const exportFileName = (now = new Date()) =>
  `caretook-export-${localDate(now, Intl.DateTimeFormat().resolvedOptions().timeZone)}.json`;

/** Save `content` as a JSON file through the browser's download. */
export const saveJson = (name: string, content: unknown) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), URL_KEPT_MS);
};
