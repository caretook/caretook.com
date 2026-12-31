import type { GroupContext } from "~/lib/app-shell/groupContext";

import { frame } from "@caretook/data/i18n";
import { isManagerRole } from "@caretook/data/permissions";
import { SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouteLoaderData } from "react-router";
import { Notice } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useSearchFull } from "~/lib/documents/documentText.sync";
import { useText } from "~/lib/i18n/useText";

/**
 * Tells a group's owners and admins, on its pages, that its search is full, with the way to the files that fill it.
 * They have every file's text on the device, so it is known here, and it goes by itself once there is room.
 */
export function SearchFullNotice() {
  const group = useRouteLoaderData<GroupContext>("group");
  if (!group || !isManagerRole(group.role)) return null;
  return <GroupSearchFull key={`${group.userId} ${group.id}`} group={group} />;
}

/** Whose notice was closed, for which group: until the app starts again, or the group had room meanwhile. */
const closedFor = new Set<string>();

function GroupSearchFull({ group: { id, userId } }: { group: GroupContext }) {
  const t = useText(frame);
  const { full, known } = useSearchFull(id);
  const whose = `${userId} ${id}`;
  const [closed, setClosed] = useState(() => closedFor.has(whose));
  const roomy = known && !full;
  if (roomy && closed) setClosed(false);
  useEffect(() => {
    if (roomy) closedFor.delete(whose);
  }, [roomy, whose]);
  if (!full || closed) return null;
  return (
    <div className="px-4 sm:px-6">
      <Notice
        tone="warning"
        icon={SearchX}
        data-search-full={id}
        action={{ label: t("searchFull.files"), to: appUrls.mostWords(id) }}
        onDismiss={() => {
          closedFor.add(whose);
          setClosed(true);
        }}
        className="mx-auto mt-2 max-w-2xl"
      >
        {t("searchFull.message")}
      </Notice>
    </div>
  );
}
