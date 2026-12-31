import type { LiveEntry } from "./useLiveEntry";

import { common, entrySections } from "@caretook/data/i18n";
import { isPaperworkDetails, PAPERWORK_LIMITS } from "@caretook/data/schema";
import { Pencil, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Button, Field, FormFooter, Message, Sheet, useLostFocus } from "~/components/ui";
import { feltSave } from "~/lib/core/savedTap";
import { useText } from "~/lib/i18n/useText";
import { EntrySection } from "./EntrySection";

/**
 * A paper's summary, as it was written: everyone sees it, and "None" while
 * there is none. Whoever may change the entry's fields gets Add on the empty
 * section's right, as Results does, and Edit under the text; both open one
 * sheet, which closes when the role that lets one write is lost. A save
 * writes the entry's details on the device (blank clears the summary) and
 * offers Undo as any field save does.
 */
export function EntrySummary({
  live,
}: {
  live: Pick<LiveEntry, "entry" | "canEditFields" | "commitSummary" | "saveError">;
}) {
  const { entry, canEditFields } = live;
  const t = useText(entrySections);
  const kit = useText(common);
  const [editing, setEditing] = useState(false);
  if (editing && !canEditFields) setEditing(false);
  const summary = isPaperworkDetails(entry.details) ? entry.details.summary : "";
  const any = summary !== "";
  // The first summary, or its clearing, swaps away the button that opened the sheet:
  // focus goes to the section's first control instead.
  const [hadAny, setHadAny] = useState<boolean>();
  const section = useLostFocus(hadAny !== undefined && hadAny !== any);
  const open = () => {
    setHadAny(any);
    setEditing(true);
  };
  return (
    <>
      <div ref={section}>
        <EntrySection
          region="summary"
          title={t("summary.title")}
          empty={!any}
          showEmpty
          action={
            canEditFields && (
              <Button
                variant="ghost"
                size="sm"
                icon={Plus}
                aria-label={t("summary.addSummary")}
                onClick={open}
                data-edit-summary=""
              >
                {t("summary.add")}
              </Button>
            )
          }
          defaultOpen
        >
          {any && (
            <p
              className="rounded-box border-base-300 bg-base-100 border px-3 py-2 wrap-break-word whitespace-pre-wrap"
              data-entry-summary=""
            >
              {summary}
            </p>
          )}
          {any && canEditFields && (
            <Button
              variant="outlined"
              size="sm"
              icon={Pencil}
              aria-label={t("summary.editSummary")}
              onClick={open}
              data-edit-summary=""
            >
              {kit("actions.edit")}
            </Button>
          )}
        </EntrySection>
      </div>
      {editing && (
        <SummarySheet
          summary={summary}
          onSave={live.commitSummary}
          saveError={live.saveError}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

/**
 * The summary in one field, as long as a summary may be. Save writes it
 * trimmed; saved unchanged, it writes nothing. A refused save says why and
 * keeps what was typed.
 */
function SummarySheet({
  summary,
  onSave,
  saveError,
  onClose,
}: {
  summary: string;
  /** Writes the summary; resolves to whether it was saved. */
  onSave: (summary: string) => Promise<boolean>;
  /** Why the last write was refused. */
  saveError: string | null;
  onClose: () => void;
}) {
  const t = useText(entrySections);
  const kit = useText(common);
  // As it opened: a sync while it's open changes neither the field nor what it's compared with.
  const [stored] = useState(summary);
  const [text, setText] = useState(stored);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);
  const saving = useRef(false);

  const save = async () => {
    // A ref: a second press lands before `busy` does.
    if (saving.current) return;
    if (text.trim() === stored) return onClose();
    saving.current = true;
    setBusy(true);
    setRefused(false);
    try {
      if (await onSave(text)) {
        feltSave("form");
        onClose();
      } else setRefused(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={t(stored ? "summary.editSummary" : "summary.addSummary")}
    >
      <form
        noValidate
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        data-summary-form=""
      >
        <Field label={t("summary.label")} labelHidden>
          {(control) => (
            <textarea
              {...control}
              name="summary"
              rows={8}
              value={text}
              maxLength={PAPERWORK_LIMITS.summary}
              onChange={(e) => setText(e.target.value)}
            />
          )}
        </Field>
        {refused && <Message tone="error">{saveError ?? kit("errors.generic")}</Message>}
        <FormFooter
          submitLabel={kit("actions.save")}
          busy={busy}
          busyLabel={kit("actions.saving")}
          cancel={{ label: kit("kit.cancel"), onCancel: onClose }}
        />
      </form>
    </Sheet>
  );
}
