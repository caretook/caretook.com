import type { GroupRow } from "~/lib/care-groups/myGroups.sync";

import { settings } from "@caretook/data/i18n";
import { useState } from "react";
import { Link } from "react-router";
import { LINK } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { rememberedGroup } from "~/lib/app-shell/lastGroup";
import { myGroupsQuery } from "~/lib/care-groups/myGroups.sync";
import { assistantsGroupFor } from "~/lib/connectors/connectGuide";
import { useText } from "~/lib/i18n/useText";
import { onDemo } from "~/lib/marketing/noindex";
import { useLiveQuery } from "~/lib/sync";

/**
 * On to the Assistants page of the group last opened on this device (or the
 * first other one where they may connect), which has the steps. None with
 * only easy roles, and none on the demo.
 */
export function AssistantsLink({ userId, initial }: { userId: string; initial: GroupRow[] }) {
  const t = useText(settings);
  const query = myGroupsQuery(userId);
  const groups = useLiveQuery<GroupRow>(query.sql, query.params, initial);
  const [remembered] = useState(() => rememberedGroup(userId));
  const group = onDemo() ? undefined : assistantsGroupFor(groups, remembered);
  if (!group) return null;
  return (
    <p data-assistants-link="">
      <Link to={appUrls.groupSettings(group.id, "assistants")} className={LINK}>
        {t("assistants.connect", { group: group.name || t("assistants.unnamedGroup") })}
      </Link>
    </p>
  );
}
