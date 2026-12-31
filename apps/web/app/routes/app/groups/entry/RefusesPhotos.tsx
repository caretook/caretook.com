import type { ReactNode, SyntheticEvent } from "react";

import { profilePages } from "@caretook/data/i18n";
import { useState } from "react";
import { isPdf } from "~/lib/documents/documentFile";
import { useText } from "~/lib/i18n/useText";

/**
 * The name a browser gives a picture that was copied as pixels, not as a file: what a word processor puts
 * beside its words, and what a screenshot has. A photo file may have it too, so the name alone tells nothing.
 */
const COPIED_PICTURE = /^image\.\w+$/i;

/**
 * Around a paper's text on the website: a photo pasted or dropped there, by its bytes, is refused by name, as at
 * the paper's files. `children` shows it (`refused`) in the editor's own frame, so full screen, whose dialog a
 * toast would lie under, says it too; typing on puts it away. Words that come with it go to the editor as ever; words
 * that are only the files' names (a computer adds them to a copied file) don't. A word processor puts a picture
 * of the same words beside them: of that one nothing is said. It is known by its name (`COPIED_PICTURE`) and by the
 * formatted words (HTML) a word processor always copies too.
 */
export function RefusesPhotos({ children }: { children: (refused: string | undefined) => ReactNode }) {
  const t = useText(profilePages);
  const [names, setNames] = useState<readonly string[]>([]);
  const refuse = async (event: SyntheticEvent, data: DataTransfer) => {
    const files = [...data.files];
    if (!files.length) return;
    const lines = data
      .getData("text/plain")
      .split(/[\r\n]+/)
      .map((line) => line.trim());
    const words = lines.some((line) => line && !files.some(({ name }) => name === line));
    if (!words) {
      event.preventDefault();
      event.stopPropagation();
    }
    // Read before anything is awaited: the clipboard is empty after.
    const formatted = data.types.includes("text/html");
    const told = words && formatted ? files.filter(({ name }) => !COPIED_PICTURE.test(name)) : files;
    const pdfs = await Promise.all(told.map(isPdf));
    setNames(told.filter((_, at) => !pdfs[at]).map(({ name }) => name));
  };
  const refused = names.map((name) => `${name}: ${t("documents.refused.websitePdfOnly")}`).join(" ");
  return (
    <div
      onPasteCapture={(e) => void refuse(e, e.clipboardData)}
      onDropCapture={(e) => void refuse(e, e.dataTransfer)}
      onInputCapture={() => names.length && setNames([])}
      data-refuses-photos=""
    >
      {children(refused || undefined)}
    </div>
  );
}
