import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medicationPages } from "@caretook/data/i18n";
import { useLocation } from "react-router";
import { MedicationCard, useMedicationLog } from "~/components/medications";
import { QuickTags } from "~/components/tags";
import { Message, TEXT_CAP } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import type { DueDoses, SchedulePass } from "@caretook/data/schema";
import { medicationSummaryLine, medicationTitle, stoppedText } from "@caretook/data/schema";

const NO_TAGS: readonly { id: string; name: string }[] = [];

/**
 * A medication in the list, as its `MedicationCard` (the whole card opens
 * its page): its name and strength, what is in it where its name doesn't say, a badge with its type at the name's
 * right edge (none when it isn't set), its form, dose and schedule, and why
 * it's taken; a stopped one also says how and when. Writers get Log on a
 * current one (`useMedicationLog`), its Dose sheet over the list. Its tags
 * show as `QuickTags` (two chips, then "+N"; × and Add tag for whoever may
 * tag it), above the card's stretched link.
 */
export function MedicationListItem({
  medication,
  passes,
  canWrite,
  due,
  dueReady,
  tags,
}: {
  medication: LocalMedication;
  passes: readonly SchedulePass[];
  canWrite: boolean;
  /** Today's doses, for an as-needed Log's warnings. */
  due: DueDoses;
  dueReady: boolean;
  tags?: readonly { id: string; name: string }[];
}) {
  const t = useText(medicationPages);
  const words = useWords();
  const stopped = stoppedText(medication, undefined, words);
  const { search } = useLocation();
  const log = useMedicationLog({ medication, passes, canWrite, due, dueReady, search });

  return (
    <MedicationCard
      medication={medication}
      ingredients={medication.ingredients}
      groupId={medication.groupId}
      stopped={!!stopped}
      data-medication-id={medication.id}
      type={medication.type}
      actions={log.control}
      notes={log.error && <Message tone="error">{log.error}</Message>}
    >
      <p className="text-muted text-sm" data-medication-summary>
        {keepUnits(medicationSummaryLine(medication, passes, words))}
      </p>
      {medication.reason && (
        <p className={`text-muted text-sm ${TEXT_CAP}`} data-medication-reason>
          {t("list.reason", { reason: medication.reason })}
        </p>
      )}
      {stopped && (
        <p className="text-muted text-sm" data-medication-stopped>
          {stopped}
        </p>
      )}
      <QuickTags
        readOnly
        target="medication"
        recordId={medication.id}
        label={medicationTitle(medication)}
        createdBy={medication.createdBy}
        max={2}
        tags={tags ?? NO_TAGS}
        className="mt-0.5"
      />
    </MedicationCard>
  );
}
