import type { SyncDb } from "~/lib/sync";
import type { GroupRow } from "~/lib/timeline/timeline.sync";

import { settings } from "@caretook/data/i18n";
import { isEasyRole } from "@caretook/data/permissions";
import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { rememberedGroup } from "~/lib/app-shell/lastGroup";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { myGroupQuery, readRows, toMyGroup } from "~/lib/timeline/timeline.sync";

/** The group last opened on this device, and its row while it's yours (for `SharingLink`). */
export const loadSharingGroup = async (db: SyncDb, userId: string) => {
  const groupId = rememberedGroup(userId) ?? "";
  return { groupId, initial: await readRows<GroupRow>(db, myGroupQuery(userId, groupId)) };
};

/**
 * On to the Members page of the group last opened on this device, where
 * what it sees of your contact details is chosen. Only while that group is
 * yours here, and not for an easy role, which can't open Members.
 */
export function SharingLink({
  userId,
  groupId,
  initial,
}: {
  userId: string;
  groupId: string;
  initial: GroupRow[];
}) {
  const t = useText(settings);
  const query = myGroupQuery(userId, groupId);
  const [group] = useLiveQuery<GroupRow>(query.sql, query.params, initial).map(toMyGroup);
  if (!group || isEasyRole(group.role)) return null;
  return (
    <p data-contact-sharing="">
      <Link to={appUrls.groupSettings(groupId, "members")} className={LINK}>
        {t("contact.sharing", { group: group.name })}
      </Link>
    </p>
  );
}
