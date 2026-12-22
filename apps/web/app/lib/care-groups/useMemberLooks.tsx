import type { ReactNode } from "react";
import type { LookMember, MemberLook } from "./memberLooks";
import type { MemberLookRow } from "./members.sync";

import { readAvatarChoice } from "@caretook/data/schema";
import { createContext, useContext, useMemo } from "react";
import { useGroup } from "../app-shell/group";
import { useMyAvatarOverlay } from "../app-shell/myAvatar";
import { useLiveQuery } from "../sync/index";
import { resolveMemberLooks } from "./memberLooks";
import { memberLooksQuery } from "./members.sync";

// The group's looks on this device, live, for the member-aware avatar: call
// sites pass a user id and never thread colors through props. Your own row
// shows your pending or just-sent choice until the synced row matches it.

const NO_ROWS: MemberLookRow[] = [];

/** Someone with no membership here (a former member, an unknown author): initials on neutral. */
export const NEUTRAL_LOOK = { neutral: true } as const;

const Looks = createContext<ReadonlyMap<string, MemberLook> | null>(null);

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

/** Serves the current group's looks to the screens below it. */
export function MemberLooksProvider({ children }: { children: ReactNode }) {
  const { id: groupId, userId } = useGroup();
  const looks = useGroupLooks(groupId, userId);
  return <Looks.Provider value={looks}>{children}</Looks.Provider>;
}

/** A user's look in the current group; neutral when they aren't a member. */
export const useMemberLook = (userId: string | null | undefined) => {
  const looks = useContext(Looks);
  return (userId ? looks?.get(userId) : undefined) ?? NEUTRAL_LOOK;
};

/** Every look in the current group, for a stack of avatars. */
export const useMemberLookOf = () => {
  const looks = useContext(Looks);
  return (userId: string) => looks?.get(userId) ?? NEUTRAL_LOOK;
};
