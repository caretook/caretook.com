import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { MemberAvatar } from "~/components/members";
import { useGroup } from "~/lib/app-shell/group";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery } from "~/lib/timeline/timeline.sync";

const NO_MEMBERS: MemberRow[] = [];

/** The signed-in member's avatar, at a chip's size. It reads the members itself: few rows show one. */
export function MyAvatar() {
  const { id, userId } = useGroup();
  const query = membersQuery(id);
  const members = useLiveQuery<MemberRow>(query.sql, query.params, NO_MEMBERS);
  const me = members.find((m) => m.user_id === userId);
  return <MemberAvatar userId={userId} name={me?.name} image={me?.image} size="xs" />;
}
