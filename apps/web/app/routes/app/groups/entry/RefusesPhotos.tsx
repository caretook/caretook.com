import type { ReactNode, SyntheticEvent } from "react";

import { profilePages } from "@caretook/data/i18n";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { saysPdf } from "~/lib/paperwork/pdfOnly";

/**
 * Around a paper's text on the website: a photo pasted or dropped there is refused by name, as at the paper's
 * files. Words pasted with a picture beside them (a word processor's) go to the editor as ever.
 */
export function RefusesPhotos({ children }: { children: ReactNode }) {
  const t = useText(profilePages);
  const refuse = (event: SyntheticEvent, data: DataTransfer) => {
    const others = [...data.files].filter((file) => !saysPdf(file));
    if (!others.length || data.getData("text/plain").trim()) return;
    event.preventDefault();
    event.stopPropagation();
    others.forEach(({ name }) => toast({ message: `${name}: ${t("documents.refused.websitePdfOnly")}` }));
  };
  return (
    <div
      onPasteCapture={(e) => refuse(e, e.clipboardData)}
      onDropCapture={(e) => refuse(e, e.dataTransfer)}
      data-refuses-photos=""
    >
      {children}
    </div>
  );
}
