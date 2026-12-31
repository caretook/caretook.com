import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medicationPages, medications } from "@caretook/data/i18n";
import { Clock } from "lucide-react";
import { flushSync } from "react-dom";
import { useLocation } from "react-router";
import { MedicationCard, ScheduleStrip, useMedicationLog } from "~/components/medications";
import { QuickTags } from "~/components/tags";
import { Button, Message, TEXT_CAP } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { appUrls } from "~/lib/app-shell/appUrls";
import { medicationSheetStateAt } from "~/lib/medications/medicationSheets";
import type { DueDoses } from "@caretook/data/schema";
import {
  medicationSummaryLine,
  medicationTitle,
  shortMedicationName,
  stoppedText,
} from "@caretook/data/schema";

const NO_TAGS: readonly { id: string; name: string }[] = [];

/**
 * A medication in the list, as its `MedicationCard` (the whole card opens
 * its page): its name and strength, what is in it where its name doesn't say, a badge with its type at the name's
 * right edge (none when it isn't set), its form, dose and schedule, and why
 * it's taken; a stopped one also says how and when. Writers get Log on a
 * current one (`useMedicationLog`), its Dose sheet over the list. Its tags
 * show as `QuickTags` (two chips, then "+N"; × and Add tag for whoever may
 * tag it), above the card's stretched link.
 *
 * A current one with no schedule says so to writers with a quiet "Set
 * schedule" in place of "Schedule unknown"; it opens the `ScheduleStrip` in
 * the row (`strip`), which stays once a schedule is set.
 */
export function MedicationListItem({
  medication,
  passes,
  canWrite,
  due,
  dueReady,
  tags,
  strip,
  onStrip,
}: {
  medication: LocalMedication;
  passes: readonly LocalPass[];
  canWrite: boolean;
  /** Its schedule's strip is open. */
  strip: boolean;
  /** Opens it, for this medication. */
  onStrip: (medicationId: string) => void;
  /** Today's doses, for an as-needed Log's warnings. */
  due: DueDoses;
  dueReady: boolean;
  tags?: readonly { id: string; name: string }[];
}) {
  const t = useText(medicationPages);
  const words = useWords();
  const stopped = stoppedText(medication, undefined, words);
  const { search } = useLocation();
  const s = useText(medications);
  const schedules = canWrite && medication.status === "current";
  const stripOpen = schedules && strip;
  // The button says it, then the strip: the words would say it twice.
  const unset = schedules && medication.schedule.type === "unknown";
  const summary = medicationSummaryLine(medication, passes, words, { schedule: !unset });
  const log = useMedicationLog({ medication, passes, canWrite, due, dueReady, search });

  return (
    <MedicationCard
      medication={medication}
      groupId={medication.groupId}
      stopped={!!stopped}
      data-medication-id={medication.id}
      type={medication.type}
      actions={log.control}
      notes={log.error && <Message tone="error">{log.error}</Message>}
    >
      {summary && (
        <p className="text-muted text-sm" data-medication-summary>
          {keepUnits(summary)}
        </p>
      )}
      {unset && !strip && (
        <Button
          size="sm"
          shape="pill"
          variant="outlined"
          icon={Clock}
          className="relative z-10 my-1 border-dashed"
          aria-label={`${s("pills.set")}: ${shortMedicationName(medication)}`}
          data-set-schedule=""
          onClick={({ currentTarget }) => {
            // The button goes with the press: the focus goes on to what it opened.
            const row = currentTarget.closest("li");
            flushSync(() => onStrip(medication.id));
            row?.querySelector<HTMLElement>("[data-pill]")?.focus();
          }}
        >
          {s("pills.set")}
        </Button>
      )}
      {stripOpen && (
        <div className="relative z-10 my-2 empty:hidden">
          <ScheduleStrip
            medication={medication}
            passes={passes}
            more={{
              to: appUrls.editMedication(medication.groupId, medication.id, "list", search),
              state: medicationSheetStateAt("schedule"),
            }}
          />
        </div>
      )}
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
