import type { MarkStatus } from "./DoseSlotRow";

import { useState } from "react";
import { MEDICATION_LIMITS, chosenMedicationName } from "@caretook/data/schema";
import { clockText } from "@caretook/data/domain";
import { medications } from "@caretook/data/i18n";
import { ConfirmDialog, Field } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useMessageText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { usePassLog } from "./usePassLog";
import type { DoseSlot } from "@caretook/data/schema";

/** A slot being marked Skipped or Refused, in its pass's round when it's in one. */
export type Marking = { slot: DoseSlot; status: MarkStatus; passLogId?: string | null };

/**
 * Skipped or Refused, with an optional note: asks, then logs it now for the
 * slot (joining `passLogId`'s round). Closes once the write is through; a
 * refusal stays, with its message.
 */
export function MarkDoseDialog({
  marking,
  groupId,
  onClose,
}: {
  marking: Marking | null;
  groupId: string;
  onClose: () => void;
}) {
  const t = useText(medications);
  const words = useWords();
  const said = useMessageText();
  const { logSlot, busy, error } = usePassLog(groupId);
  const [note, setNote] = useState("");

  const status = marking?.status === "refused" ? "refused" : "skipped";
  return (
    <ConfirmDialog
      open={marking !== null}
      title={
        marking
          ? t(`mark.title.${status}`, {
              medication: keepUnits(chosenMedicationName(marking.slot.medication)),
              time: clockText(marking.slot.time, words),
            })
          : ""
      }
      message={said(error)}
      confirmLabel={t(`mark.confirm.${status}`)}
      confirmDisabled={busy}
      onConfirm={() => {
        if (!marking) return;
        void logSlot(marking.slot, marking.status, { note, passLogId: marking.passLogId }).then((ok) => {
          if (!ok) return;
          setNote("");
          onClose();
        });
      }}
      onClose={() => {
        setNote("");
        onClose();
      }}
    >
      <Field label={t("mark.note")} kind="textarea">
        {(control) => (
          <textarea
            {...control}
            rows={2}
            maxLength={MEDICATION_LIMITS.doseNote}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            data-mark-note
          />
        )}
      </Field>
    </ConfirmDialog>
  );
}
