import type { DueDoses, SchedulePass } from "@caretook/data/schema";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medicationPages } from "@caretook/data/i18n";
import { hasNoSlot, shortMedicationName, scheduleWithPasses } from "@caretook/data/schema";
import { Plus } from "lucide-react";
import { Button } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";
import { AsNeededLogButton, useAsNeededLog } from "./AsNeededLog";

/**
 * A medication's "+ Log", the same in the list's row and on its own page:
 * writers', on a current one (else `control` is null). A scheduled or
 * interval medication opens the Dose sheet on it, over the list (closing or
 * saving it comes back to where it was opened, `search` kept for the list's);
 * an as-needed one (its own schedule, or an as-needed Med time's) or one with
 * an unknown schedule logs a dose now, asking first past its maximum, so only
 * once today's doses are known (`dueReady`): until then it's hidden but keeps its space, or the
 * name beside it would wrap again when it shows. `error` is that save's.
 * `variant`: outlined where it stands on the tinted page.
 */
export function useMedicationLog({
  medication,
  passes,
  canWrite,
  due,
  dueReady,
  search,
  variant,
}: {
  medication: LocalMedication;
  passes: readonly SchedulePass[];
  canWrite: boolean;
  /** Today's doses (`useDueDoses`), for an as-needed Log's warnings. */
  due: DueDoses;
  dueReady: boolean;
  /** The list's search, for the sheet's URL. */
  search?: string;
  variant?: "outlined";
}) {
  const t = useText(medicationPages);
  const logging = useAsNeededLog(medication.groupId, due, medication);
  const control = () => {
    if (!canWrite || medication.status !== "current") return null;
    // A medication in an as-needed Med time is as needed too. Neither that nor an unknown schedule has a
    // due dose for the Dose sheet to open on.
    if (hasNoSlot(scheduleWithPasses(medication.schedule, passes)))
      return (
        <span className={dueReady ? "flex" : "invisible flex"}>
          <AsNeededLogButton medication={medication} logging={logging} variant={variant} />
        </span>
      );
    return (
      <Button
        size="sm"
        variant={variant}
        icon={Plus}
        to={appUrls.medicationListDose(medication.groupId, medication.id, search)}
        state={SHEET_LINK_STATE}
        preventScrollReset
        aria-label={t("log.doseOf", { medication: shortMedicationName(medication) })}
        data-log-dose=""
      >
        {t("log.button")}
      </Button>
    );
  };
  return { control: control(), error: logging.error };
}
