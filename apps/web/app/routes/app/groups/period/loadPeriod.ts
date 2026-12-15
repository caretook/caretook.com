import type { SyncDb } from "~/lib/sync";

import { data } from "react-router";
import { readCarePeriodPage } from "~/lib/care-periods/carePeriods.sync";

/**
 * The period's page (`readCarePeriodPage`). A period that isn't on the
 * device, is deleted, or is in another group is a 404 with no names. (The
 * group route has already turned away a non-member.)
 */
export async function loadPeriod(db: SyncDb, groupId: string, periodId: string) {
  const page = await readCarePeriodPage(db, groupId, periodId);
  if (!page) throw data("Not found", { status: 404 });
  return page;
}
