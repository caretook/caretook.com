import { medicationPages } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HelpPageLink } from "~/components/shell";
import { Button, ConfirmDialog } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { doseUndoLabel } from "~/lib/medications/passUndo";
import { useLogDose } from "./useLogDose";
import { offerUndoToast, useUndoToast } from "./usePassLog";
import type { DueDoses, TitledMedication } from "@caretook/data/schema";
import { doseWarnings, doseWarningText, chosenMedicationName, slotAmount } from "@caretook/data/schema";

type Medication = TitledMedication & { id: string; dose: string | null };

/**
 * An as-needed dose given now (Schedule's as-needed rows, the list and a medication's page): a tap
 * logs it, unless it would pass the maximum or follow one just given; then it
 * asks first (`warning`), and still logs on `confirm`. `error` is the save's.
 * On the Schedule tab and a medication's page (`UndoToastProvider`) a save offers Undo as a toast
 * ("Tylenol logged · Undo"). A medication in an as-needed Med time logs its
 * amount there (its schedule as today reads it, `due.asNeeded`), else its dose.
 */
export function useAsNeededLog(groupId: string, due: DueDoses, medication: Medication) {
  const { log, busy, error, loggedId } = useLogDose(groupId);
  const words = useWords();
  const [warning, setWarning] = useState<string | null>(null);
  const asToast = useUndoToast();
  const offered = useRef<string | null>(null);
  useEffect(() => {
    if (!asToast || !loggedId || offered.current === loggedId) return;
    offered.current = loggedId;
    offerUndoToast(groupId, doseUndoLabel(medication.name, "given", activeWords()), [loggedId]);
  }, [asToast, loggedId, groupId, medication.name]);
  const give = (anyway = false) => {
    const schedule = due.asNeeded.find((a) => a.medication.id === medication.id)?.medication.schedule;
    const amount = slotAmount(medication, schedule?.type === "asNeeded" ? schedule : null);
    log({ medicationId: medication.id, status: "given", amount }, { anyway });
  };
  return {
    busy,
    error,
    warning,
    tap: () => {
      const found = doseWarnings(due, { medicationId: medication.id, status: "given" }, new Date());
      if (found.length) setWarning(found.map((w) => doseWarningText(w, due.timeZone, words)).join(" "));
      else give();
    },
    confirm: () => {
      setWarning(null);
      give(true);
    },
    cancel: () => setWarning(null),
  };
}

/** `useAsNeededLog`'s Log button and its "Log anyway?" confirm. */
export function AsNeededLogButton({
  medication,
  logging,
  variant,
}: {
  medication: Medication;
  logging: ReturnType<typeof useAsNeededLog>;
  /** Outlined where it stands on the tinted page. */
  variant?: "outlined";
}) {
  const t = useText(medicationPages);
  const title = chosenMedicationName(medication);
  return (
    <>
      <Button
        size="sm"
        variant={variant}
        icon={Plus}
        disabled={logging.busy}
        aria-label={t("log.doseOf", { medication: title })}
        data-log-as-needed=""
        onClick={logging.tap}
      >
        {t("log.button")}
      </Button>
      <ConfirmDialog
        open={logging.warning !== null}
        title={t("log.anywayTitle", { medication: title })}
        message={logging.warning}
        confirmLabel={t("log.anyway")}
        onConfirm={logging.confirm}
        onClose={logging.cancel}
      >
        {/* Closes the warning first: the native dialog would hide the "needs a connection" toast. */}
        <HelpPageLink page="asNeeded" onPress={logging.cancel} />
      </ConfirmDialog>
    </>
  );
}
