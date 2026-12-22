import type { SyncDb } from "~/lib/sync";

import { data } from "react-router";
import { readCarePeriodPage } from "~/lib/care-periods/carePeriods.sync";
import { loadPlaceRows } from "~/lib/care-periods/placeChoices";

/**
 * The period's page (`readCarePeriodPage`), and the group's providers for
 * the places of the periods before and after (`neighbourPlaceRows`). A period that isn't on the
 * device, is deleted, or is in another group is a 404 with no names. (The
 * group route has already turned away a non-member.)
 */
export async function loadPeriod(db: SyncDb, groupId: string, periodId: string) {
  const [page, neighbourPlaceRows] = await Promise.all([
    readCarePeriodPage(db, groupId, periodId),
    loadPlaceRows(db, groupId),
  ]);
  if (!page) throw data("Not found", { status: 404 });
  return { ...page, neighbourPlaceRows };
}
