import type { UnsavedLine } from "~/lib/app-shell/unsavedChanges";

import { settings } from "@caretook/data/i18n";
import { unsavedSentence } from "~/lib/app-shell/unsavedChanges";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

/** A line's sentence, and how many changes it stands for when more than one. */
export function UnsavedLineText({ line }: { line: UnsavedLine }) {
  const t = useText(settings);
  return (
    <p className="text-sm" data-not-saved-text="">
      {unsavedSentence(line, useWords())}
      {line.count > 1 && (
        <span className="text-muted"> · {t("notSaved.changes", { count: line.count })}</span>
      )}
    </p>
  );
}
