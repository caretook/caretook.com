import type { LookMember, MemberLook } from "./memberLooks";
import type { MemberLookRow } from "./memberLooks.sync";

import { readAvatarChoice } from "@caretook/data/schema";
import { useMemo } from "react";
import { useMyAvatarOverlay } from "../app-shell/myAvatar";
import { useLiveQuery } from "../sync/index";
import { resolveMemberLooks } from "./memberLooks";
import { memberLooksQuery } from "./memberLooks.sync";

// Apart from `useMemberLooks`, whose group context brings the timeline's
// queries: the header's avatar loads this with every page. Your own row shows
// your pending or just-sent choice until the synced row matches it.

const NO_ROWS: MemberLookRow[] = [];

/**
 * Every member's look in the group, live, by user id; none without a group.
 * `userId` is the signed-in member's.
 */
export const useGroupLooks = (
  groupId: string | undefined,
  userId: string,
): ReadonlyMap<string, MemberLook> => {
  const query = memberLooksQuery(groupId ?? "");
  const rows = useLiveQuery<MemberLookRow>(query.sql, query.params, NO_ROWS);
  const mine = rows.find((row) => row.user_id === userId);
  const myColor = mine?.avatar_color;
  const myIcon = mine?.avatar_icon;
  const onDevice = !!mine;
  const synced = useMemo(
    () => (onDevice ? readAvatarChoice({ color: myColor, icon: myIcon }) : null),
    [onDevice, myColor, myIcon],
  );
  const overlay = useMyAvatarOverlay(userId, synced);
  return useMemo(() => {
    const members = rows.flatMap((row): LookMember[] =>
      row.user_id === null
        ? []
        : [
            {
              userId: row.user_id,
              membershipId: row.id,
              joinedAt: row.created_at,
              color: row.user_id === userId && overlay ? overlay.color : row.avatar_color,
              icon: row.user_id === userId && overlay ? overlay.icon : row.avatar_icon,
            },
          ],
    );
    return resolveMemberLooks(members);
  }, [rows, userId, overlay]);
};
