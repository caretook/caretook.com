import { useState } from "react";
import { entries } from "@caretook/data/i18n";
import { TIMELINE_LIMITS } from "@caretook/data/schema";
import { ConfirmDialog, Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * Cancelling an event: a confirm with an optional reason ("Office called,
 * doctor out sick"). Enter in the reason confirms; "Keep it" and Escape
 * close without cancelling. The reason starts empty each time it opens.
 */
export function CancelEventDialog({
  open,
  onConfirm,
  onClose,
}: {
  open: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useText(entries);
  const [reason, setReason] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setReason("");
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("cancelEvent.title")}
      message={t("cancelEvent.message")}
      confirmLabel={t("cancelEvent.confirm")}
      cancelLabel={t("cancelEvent.keep")}
      onConfirm={() => onConfirm(reason)}
      onClose={onClose}
    >
      <Field label={t("cancelEvent.reason")}>
        {(control) => (
          <input
            {...control}
            type="text"
            value={reason}
            maxLength={TIMELINE_LIMITS.cancelReason}
            placeholder={t("cancelEvent.reasonExample")}
            autoComplete="off"
            enterKeyHint="done"
            data-cancel-reason
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onConfirm(reason);
              }
            }}
            className="input w-full"
          />
        )}
      </Field>
    </ConfirmDialog>
  );
}
