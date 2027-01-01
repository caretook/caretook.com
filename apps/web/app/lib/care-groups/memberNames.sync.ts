import type { MemberRow } from "../timeline/timeline.sync";

import { groupPages } from "@caretook/data/i18n";
import { useCallback } from "react";
import { useText } from "../i18n/useText";
import type { SyncDb } from "../sync/index";
import { useLiveQuery } from "../sync/index";
import { membersQuery } from "../timeline/timeline.sync";

/** The group's members for a loader: `useMemberNames`' `initial`. */
export const loadMemberRows = (db: SyncDb, groupId: string) => {
  const { sql, params } = membersQuery(groupId);
  return db.powersync.getAll<MemberRow>(sql, params);
};

/**
 * The group's members' names, live: "you" for `meId`, "Former member" for
 * someone no longer in the group (Today's "Ann logged 2 of 3"). `initial` is the
 * loader's (`loadMemberRows`), so no member reads as a former one until the
 * watch answers.
 */
export function useMemberNames(groupId: string, meId: string, initial: MemberRow[]) {
  const t = useText(groupPages);
  const q = membersQuery(groupId);
  const rows = useLiveQuery<MemberRow>(q.sql, q.params, initial);
  return useCallback(
    (userId: string) =>
      userId === meId
        ? t("members.you")
        : (rows.find((r) => r.user_id === userId)?.name ?? t("members.former")),
    [rows, meId, t],
  );
}
