import type { RefObject } from "react";
import type { QuickEntryStart } from "./useQuickEntry";

import { common, jot } from "@caretook/data/i18n";
import { Button, Field, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { isPage } from "./isPage";

/** Where the field had the cursor, null while it hasn't focus. */
export type OpeningCaret = { start: number; end: number } | null;

/**
 * The quick entry sheet's field while its box is still loading (`QuickEntrySheet`): a tap in the page's first
 * moment gets the window and a field to type in at once, with a phone's keyboard, which comes up only for a
 * focus in the tap itself. The box takes over what was typed and the cursor (`caretRef`). Enter waits for it: only
 * the box can save.
 */
export function QuickEntryOpening({
  fieldRef,
  caretRef,
  plain,
  line,
  onLine,
  onPage,
  failed,
  onRetry,
}: {
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  caretRef: RefObject<OpeningCaret>;
  plain: boolean;
  line: QuickEntryStart;
  onLine: (line: QuickEntryStart) => void;
  /** Takes a pasted page (`isPage`), which is no line being typed; without it (no box will come to show it) the field keeps the words. */
  onPage?: (text: string) => void;
  failed: boolean;
  onRetry: () => void;
}) {
  const t = useText(jot);
  const c = useText(common);
  const keep = (el: HTMLTextAreaElement) => {
    caretRef.current = { start: el.selectionStart, end: el.selectionEnd };
  };
  return (
    <div className="space-y-2 pt-2" data-quick-entry>
      <Field label={t("box.label")} kind="textarea" labelHidden>
        {(control) => (
          <textarea
            {...control}
            ref={fieldRef}
            name="quickEntry"
            rows={1}
            className={`${control.className ?? ""} field-sizing-content max-h-48 min-h-11 resize-none text-base`}
            placeholder={t(plain ? "plainBox.placeholder" : "box.pastePlaceholder")}
            autoComplete="off"
            enterKeyHint="done"
            value={line.text}
            onChange={(e) => {
              const text = e.target.value;
              keep(e.target);
              onLine({
                text,
                startedAt: text.trim() ? (line.startedAt ?? Date.now()) : null,
                counted: false,
              });
            }}
            onFocus={(e) => keep(e.target)}
            onSelect={(e) => keep(e.currentTarget)}
            onBlur={() => {
              caretRef.current = null;
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text/plain");
              if (!onPage || !isPage(text)) return;
              e.preventDefault();
              onPage(text);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) e.preventDefault();
            }}
          />
        )}
      </Field>
      <Message tone="error">{failed ? t("box.failed") : undefined}</Message>
      {failed && (
        <div className="flex justify-end">
          <Button onClick={onRetry}>{c("kit.tryAgain")}</Button>
        </div>
      )}
    </div>
  );
}
