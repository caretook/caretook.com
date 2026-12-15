import type { PrintRecipient } from "../medications/printSheet";
import type { loadWeeklyData } from "./loadWeeklyData";
import type { MedicationRow, RecipientRow } from "~/lib/medications/medications.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";

import { useMemo, useState } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { scheduleChangesQuery } from "~/lib/medications/doseFeed.sync";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationsQuery, recipientQuery, toMedications } from "~/lib/medications/medications.sync";
import { toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { sheetStart, weekChangesFrom, weeklySheet } from "./weeklySheet";

/** The weekly sheet from `start` ("YYYY-MM-DD"; null is this week), live from the device. */
export function useWeeklySheet(
  groupId: string,
  start: string | null,
  initial: Awaited<ReturnType<typeof loadWeeklyData>>,
) {
  const group = useGroup();
  const words = useWords();
  // "This week" and the day printed are the page's when it opened.
  const [now] = useState(() => new Date());

  const meds = medicationsQuery(groupId);
  const medicationRows = useLiveQuery<MedicationRow>(meds.sql, meds.params, initial.medicationRows);
  const rec = recipientQuery(groupId);
  const recipientRows = useLiveQuery<RecipientRow>(rec.sql, rec.params, initial.recipientRows);
  const passes = useSchedulePasses(groupId, initial.passRows);
  // The week's change entries, so each day reads the schedule it had.
  const zone = recipientRows[0]?.time_zone;
  const changesFrom = weekChangesFrom(sheetStart(start, now, zone), zone);
  const changesQ = scheduleChangesQuery(groupId, changesFrom);
  const changeRows = useLiveQuery<EntryRow>(changesQ.sql, changesQ.params, initial.changeRows);
  const changes = useMemo(() => toTimelineEntries(changeRows), [changeRows]);

  return useMemo(() => {
    const row = recipientRows[0];
    const recipient: PrintRecipient | null = row
      ? {
          name: row.name ?? "",
          preferredName: row.preferred_name,
          dateOfBirth: row.date_of_birth,
          timeZone: row.time_zone,
        }
      : null;
    return weeklySheet({
      recipient,
      groupName: group.name,
      medications: toMedications(medicationRows),
      passes,
      changes,
      weekStart: start,
      now,
      words,
    });
  }, [recipientRows, medicationRows, passes, changes, group.name, start, now, words]);
}
