import type { MedicationSchedule } from "@caretook/data/schema";
import type { DosingUpdate } from "~/lib/medications/listedUpdate";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { ReviewChange } from "../scan/ReviewUpdates";

import { medications, scan } from "@caretook/data/i18n";
import { scheduleText } from "@caretook/data/schema";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

/**
 * What a scanned page would change in a medication the group has, in words: a line a change, old → new
 * (`ChangeLines`), and `after`, what stays as it is. One wording for a list's row and for a paper's.
 */
export function useDosingChanges(passes: readonly LocalPass[]) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const times = (schedule: MedicationSchedule) => scheduleText(schedule, passes, null, words);
  /** The times an update would write: one every so many hours starts now, which is said. */
  const newTimes = (schedule: MedicationSchedule) =>
    schedule.type === "interval" ? said("list.firstNow", { schedule: times(schedule) }) : times(schedule);
  return (
    update: Pick<DosingUpdate, "changes" | "timesStay" | "doseStays">,
  ): { changes: ReviewChange<"strength" | "directions">[]; after: string[] } => ({
    changes: update.changes.map((change) => {
      const label = { strength: t("form.strength"), directions: t("form.directions") };
      const [what, was, now] =
        change.field === "schedule"
          ? [said("list.doseTimes"), times(change.from), newTimes(change.to)]
          : [label[change.field], change.from, change.to];
      return {
        id: change.field,
        // The dose times are read from the directions: their "?" is the directions'.
        key: change.field === "schedule" ? ("directions" as const) : change.field,
        label: what,
        text: was === null ? now : said("check.change", { from: was, to: now }),
        heard:
          was === null
            ? said("check.changeNewHeard", { label: what, to: now })
            : said("check.changeHeard", { label: what, from: was, to: now }),
      };
    }),
    after: [
      ...(update.timesStay ? [said("list.timesStay")] : []),
      ...(update.doseStays ? [said("list.doseStays", { dose: update.doseStays })] : []),
    ],
  });
}
