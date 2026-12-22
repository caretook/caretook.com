import type { ReactNode } from "react";
import type { MemberLook } from "./memberLooks";

import { createContext, useContext } from "react";
import { useGroup } from "../app-shell/group";
import { useGroupLooks } from "./useGroupLooks";

// The group's looks on this device, live, for the member-aware avatar: call
// sites pass a user id and never thread colors through props.

/** Someone with no membership here (a former member, an unknown author): initials on neutral. */
export const NEUTRAL_LOOK = { neutral: true } as const;

const Looks = createContext<ReadonlyMap<string, MemberLook> | null>(null);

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
