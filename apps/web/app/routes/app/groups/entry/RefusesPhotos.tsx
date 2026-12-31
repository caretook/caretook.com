import type { ReactNode, SyntheticEvent } from "react";

import { profilePages } from "@caretook/data/i18n";
import { useState } from "react";
import { isPdf } from "~/lib/documents/documentFile";
import { useText } from "~/lib/i18n/useText";

/**
 * Around a paper's text on the website: a photo pasted or dropped there, by its bytes, is refused by name, as at
 * the paper's files. `children` shows it (`refused`) in the editor's own frame, so full screen, whose dialog a
 * toast would lie under, says it too; typing on puts it away. Words that come with a picture beside them (a word
 * processor adds one of the same words) go to the editor as ever, and nothing is said.
 */
export function RefusesPhotos({ children }: { children: (refused: string | undefined) => ReactNode }) {
  const t = useText(profilePages);
  const [names, setNames] = useState<readonly string[]>([]);
  const refuse = async (event: SyntheticEvent, data: DataTransfer) => {
    const files = [...data.files];
    if (!files.length || data.getData("text/plain").trim()) return;
    event.preventDefault();
    event.stopPropagation();
    const pdfs = await Promise.all(files.map(isPdf));
    setNames(files.filter((_, at) => !pdfs[at]).map(({ name }) => name));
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
