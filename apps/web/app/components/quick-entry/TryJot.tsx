import type { ConditionRow } from "~/lib/profiles/conditions.sync";
import type { QuickEntrySize } from "./QuickEntryBox";

import { useMemo } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { useCachedSettings } from "~/lib/app-shell/me";
import { conditionsQuery, toConditions } from "~/lib/profiles/conditions.sync";
import { useLiveQuery } from "~/lib/sync";
import { QuickEntryBox } from "./QuickEntryBox";
import { TRY_JOT_INTRO, tryJotLines } from "./quickEntryCopy";
import { useQuickEntryReads } from "./useQuickEntryReads";

/** Until the query reports. Stable (useLiveQuery compares it). */
const UNKNOWN: ConditionRow[] = [];

/**
 * Try Jot: what Jot does, lines made from the group's own records
 * (`tryJotLines`; none until the device has answered, so none changes under a
 * finger) and the box, which stays on this page after Save. A tapped line
 * fills the box and waits. The page that hosts it has the heading
 * (`TRY_JOT_TITLE`), and shows it only to roles that log. `size` is the box's.
 */
export function TryJot({ size }: { size?: QuickEntrySize }) {
  const { id: groupId, userId } = useGroup();
  const { units } = useCachedSettings(userId);
  const reads = useQuickEntryReads(groupId);
  const { providers, medications, loaded } = reads;
  const query = conditionsQuery(groupId);
  const conditionRows = useLiveQuery<ConditionRow>(query.sql, query.params, UNKNOWN);
  const tryLines = useMemo(
    () =>
      loaded && conditionRows !== UNKNOWN
        ? tryJotLines({ providers, medications, conditions: toConditions(conditionRows) })
        : undefined,
    [loaded, providers, medications, conditionRows],
  );
  return (
    <div className="space-y-3" data-try-jot="">
      <p>{TRY_JOT_INTRO}</p>
      <QuickEntryBox groupId={groupId} units={units} size={size} reads={reads} tryLines={tryLines} stay />
    </div>
  );
}
