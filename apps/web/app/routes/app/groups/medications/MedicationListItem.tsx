import type { LocalMedication } from "~/lib/medications/medications.sync";

import { labelWords, medicationPages } from "@caretook/data/i18n";
import { medicationType, medicationTypeBadge } from "@caretook/data/labels/medicationTypes";
import { Plus } from "lucide-react";
import { useLocation } from "react-router";
import { MedicationCard } from "~/components/medications";
import { QuickTags } from "~/components/tags";
import { Badge, Button, Message } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";
import { AsNeededLogButton, useAsNeededLog } from "./AsNeededLog";
import type { DueDoses, SchedulePass } from "@caretook/data/schema";
import {
  medicationSummaryLine,
  medicationTitle,
  scheduleWithPasses,
  stoppedText,
} from "@caretook/data/schema";

const NO_TAGS: readonly { id: string; name: string }[] = [];

/**
 * A medication in the list, as its `MedicationCard` (the whole card opens
 * its page): its name and strength, a badge with its type at the name's
 * right edge (none when it isn't set), its form, dose and schedule, and why
 * it's taken; a stopped one also says how and when. Writers get Log on a
 * current one: a scheduled or interval medication opens the Dose sheet on it, over the
 * list (closing or saving it comes back to the list, search kept), an
 * as-needed one (its own schedule, or an as-needed Med time's) logs a dose now (asking first past its maximum, once
 * today's doses are known: `dueReady`). A stopped one has no Log. Its tags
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
  const typeLabel = medication.type ? labelWords({ medicationType }, medication.type, words) : null;
  const logging = useAsNeededLog(medication.groupId, due, medication);
  const canLog = canWrite && medication.status === "current";
  const title = medicationTitle(medication);
  const { search } = useLocation();

  // A medication in an as-needed Med time is as needed too.
  const asNeeded = scheduleWithPasses(medication.schedule, passes).type === "asNeeded";
  const log = !canLog ? null : asNeeded ? (
    dueReady && <AsNeededLogButton medication={medication} logging={logging} />
  ) : (
    <Button
      size="sm"
      icon={Plus}
      to={appUrls.medicationListDose(medication.groupId, medication.id, search)}
      state={SHEET_LINK_STATE}
      preventScrollReset
      aria-label={t("log.doseOf", { medication: title })}
      data-log-dose=""
    >
      {t("log.button")}
    </Button>
  );

  return (
    <MedicationCard
      medication={medication}
      groupId={medication.groupId}
      stopped={!!stopped}
      data-medication-id={medication.id}
      badge={
        medication.type && (
          <span
            className="mt-0.5 flex shrink-0"
            title={typeLabel ?? undefined}
            data-medication-type={medication.type}
          >
            <Badge>
              <span aria-hidden="true">{labelWords({ medicationTypeBadge }, medication.type, words)}</span>
              <span className="sr-only">{typeLabel}</span>
            </Badge>
          </span>
        )
      }
      actions={log}
      notes={logging.error && <Message tone="error">{logging.error}</Message>}
    >
      <p className="text-muted text-sm" data-medication-summary>
        {medicationSummaryLine(medication, passes, words)}
      </p>
      {medication.reason && (
        <p className="text-muted text-sm" data-medication-reason>
          <span className="sr-only">{t("list.reason")} </span>
          {medication.reason}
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
        label={title}
        createdBy={medication.createdBy}
        max={2}
        tags={tags ?? NO_TAGS}
        className="mt-0.5"
      />
    </MedicationCard>
  );
}
