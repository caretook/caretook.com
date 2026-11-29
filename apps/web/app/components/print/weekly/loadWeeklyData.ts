import type { SyncDb } from "~/lib/sync";
import type { MedicationRow, RecipientRow } from "~/lib/medications/medications.sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";

import { scheduleChangesQuery } from "~/lib/appointments/visitPrep.sync";
import { loadSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationsQuery, recipientQuery } from "~/lib/medications/medications.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { sheetStart, weekChangesFrom } from "./weeklySheet";

/**
 * What the sheet is made from, as the page opens: the starting rows for
 * `useWeeklySheet`'s live queries. `start` is the URL's week ("YYYY-MM-DD";
 * null is this week): its change entries are read from the day before it on.
 */
export async function loadWeeklyData(
  db: SyncDb,
  groupId: string,
  start: string | null = null,
  now = new Date(),
) {
  const [medicationRows, recipientRows, passRows] = await Promise.all([
    readRows<MedicationRow>(db, medicationsQuery(groupId)),
    readRows<RecipientRow>(db, recipientQuery(groupId)),
    loadSchedulePasses(db, groupId),
  ]);
  const zone = recipientRows[0]?.time_zone;
  const changeRows = await readRows<EntryRow>(
    db,
    scheduleChangesQuery(groupId, weekChangesFrom(sheetStart(start, now, zone), zone)),
  );
  return { medicationRows, recipientRows, passRows, changeRows };
}
