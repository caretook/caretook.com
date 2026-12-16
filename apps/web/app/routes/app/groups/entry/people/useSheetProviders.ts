import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { PendingProviderRow } from "~/lib/timeline/entryPage.sync";

import { useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { entryProvidersQuery, toProviders } from "~/lib/providers/providers.sync";
import { useLiveQuery } from "~/lib/sync";
import { pendingProvidersQuery } from "~/lib/timeline/entryPage.sync";

const NO_ROWS: ProviderRow[] = [];
const NO_PENDING: PendingProviderRow[] = [];

/** The entry's providers: the linked ones, else the draft's (as the page's With row reads them). */
export function useSheetProviders(entryId: string, ids: readonly string[]) {
  const { id: groupId } = useGroup();
  const query = entryProvidersQuery(entryId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, NO_ROWS);
  const waitingQuery = pendingProvidersQuery(groupId, ids);
  const waitingRows = useLiveQuery<PendingProviderRow>(waitingQuery.sql, waitingQuery.params, NO_PENDING);
  return useMemo(() => {
    const linked = toProviders(rows);
    // Rows read for the ids before a drop or a save stay up a moment: only those still waiting.
    return linked.length ? linked : toProviders(waitingRows).filter(({ id }) => ids.includes(id));
  }, [rows, waitingRows, ids]);
}
