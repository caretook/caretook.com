import type { AvatarSize } from "~/components/ui/UserAvatar";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { useMemo } from "react";
import { MemberAvatar } from "~/components/members";
import { AvatarSpace } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { latestLiveRows, useLiveQuery } from "~/lib/sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";

/** Stands for "not read yet": an answer, even with no members, is another array. */
const NOT_READ: MemberRow[] = [];

/**
 * The signed-in member's avatar, at a chip's size (`size`: a row end's `row`). It reads the members
 * itself: few rows show one. Its first render has them when something on the
 * screen reads them already; until they're read it keeps the avatar's space.
 */
export function MyAvatar({ size = "xs" }: { size?: AvatarSize } = {}) {
  const { id, userId } = useGroup();
  const { sql, params, initial } = useMemo(() => {
    const query = membersQuery(id);
    return { ...query, initial: latestLiveRows<MemberRow>(query.sql, query.params) ?? NOT_READ };
  }, [id]);
  const members = useLiveQuery<MemberRow>(sql, params, initial);
  if (members === NOT_READ) return <AvatarSpace size={size} />;
  const me = members.find((m) => m.user_id === userId);
  return <MemberAvatar userId={userId} name={me?.name} image={me?.image} size={size} />;
}
