import type { AsNeededRound, DueDoses } from "@caretook/data/schema";

import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { titledWarning } from "@caretook/data/domain";
import { medicationPages, medications } from "@caretook/data/i18n";
import { usePassLog } from "~/components/medications";
import { Button, ConfirmDialog, List, Message, TITLE_SECTION } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { AsNeededRow } from "./AsNeededRow";
import {
  asNeededCountText,
  doseWarningText,
  chosenMedicationName,
  nextAllowedText,
  passTimingText,
} from "@caretook/data/schema";

/**
 * An as-needed Med time on Today: its name and limits ("As needed, up to 4 in
 * 24 hours, at least 4 hours apart"), its rounds ("1 of 4 in the last 24 hours") and when the
 * next is allowed (the round's `nextAt`), and, for writers, **Given all** (one dose of each of its
 * medications, given now, as one round; then Undo). Past its maximum or
 * within its gap Given all asks first ("Log anyway?") and still logs on
 * confirm. Below, each medication's own `AsNeededRow` with its own Log.
 * Viewers see the same without logging controls.
 */
export function AsNeededPassGroup({
  round,
  due,
  groupId,
  canWrite,
}: {
  round: AsNeededRound;
  due: DueDoses;
  groupId: string;
  canWrite: boolean;
}) {
  const t = useText(medications);
  const pages = useText(medicationPages);
  const words = useWords();
  const { givenAll, busy, error } = usePassLog(groupId);
  const [warning, setWarning] = useState<string | null>(null);
  const next = nextAllowedText(round, due, words);
  const count = asNeededCountText({ count: round.count, max: round.timing.maxPerDay ?? null }, words);
  const titleOf = (medicationId: string) => {
    const item = round.medications.find((a) => a.medication.id === medicationId);
    return item ? keepUnits(chosenMedicationName(item.medication)) : "";
  };

  const tap = () => {
    const found = round.warnings(new Date());
    if (!found.length) return void givenAll(round);
    setWarning(
      found
        .map((w) => titledWarning(titleOf(w.medicationId), doseWarningText(w, due.timeZone, words)))
        .join(" "),
    );
  };

  return (
    <section
      aria-label={round.name}
      className="rounded-box border-base-300 bg-base-100 border"
      data-as-needed-pass={round.passId}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
        <div className="min-w-0 flex-1">
          <h3 className={TITLE_SECTION} data-pass-name>
            {round.name}
          </h3>
          <p className="text-muted text-sm" data-pass-timing>
            {passTimingText(round.timing, words)}
          </p>
          <p className="text-muted text-sm" data-as-needed-count>
            {count}
          </p>
          {next && (
            <p className="text-muted text-sm" data-as-needed-next>
              {next}
            </p>
          )}
        </div>
        {canWrite && (
          <Button
            variant="outlined"
            size="sm"
            icon={CheckCheck}
            disabled={busy}
            aria-label={t("pass.givenAllOf", { pass: round.name })}
            data-given-all=""
            onClick={tap}
          >
            {t("pass.givenAll")}
          </Button>
        )}
        {error && (
          <Message tone="error" className="w-full">
            {error}
          </Message>
        )}
      </div>
      <div className="border-base-300 border-t p-2">
        <List>
          {round.medications.map((item) => (
            <AsNeededRow
              key={item.medication.id}
              item={item}
              due={due}
              groupId={groupId}
              canWrite={canWrite}
            />
          ))}
        </List>
      </div>
      {canWrite && (
        <ConfirmDialog
          open={warning !== null}
          title={pages("log.anywayTitle", { medication: round.name })}
          message={warning}
          confirmLabel={pages("log.anyway")}
          onConfirm={() => {
            setWarning(null);
            void givenAll(round);
          }}
          onClose={() => setWarning(null)}
        />
      )}
    </section>
  );
}
