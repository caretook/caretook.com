import type { MemberRow } from "../timeline/timeline.sync";

import { groupPages } from "@caretook/data/i18n";
import { useCallback } from "react";
import { useText } from "../i18n/useText";
import { useLiveQuery } from "../sync/index";
import { membersQuery } from "../timeline/timeline.sync";

const NO_MEMBERS: MemberRow[] = [];

/**
 * The group's members' names, live: "you" for `meId`, "Former member" for
 * someone no longer in the group (Today's "Ann logged 2 of 3").
 */
export function useMemberNames(groupId: string, meId: string) {
  const t = useText(groupPages);
  const q = membersQuery(groupId);
  const rows = useLiveQuery<MemberRow>(q.sql, q.params, NO_MEMBERS);
  return useCallback(
    (userId: string) =>
      userId === meId
        ? t("members.you")
        : (rows.find((r) => r.user_id === userId)?.name ?? t("members.former")),
    [rows, meId, t],
  );
}
