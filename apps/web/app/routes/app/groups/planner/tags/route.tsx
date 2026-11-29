import type { Route } from "./+types/route";
import type { TagRow, TagUseRow } from "~/lib/tags/tags.sync";

import { redirect } from "react-router";
import { useGroupTags, useGroupTagUses } from "~/components/tags";
import { EmptyState, Page } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";
import { sessionContext } from "~/lib/auth/session";
import { groupTagUsesQuery, tagsQuery } from "~/lib/tags/tags.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { PlannerHeader } from "../PlannerHeader";
import { TagSection } from "./TagSection";

// Shared by web + native. The Planner's Tags tab: every tag of the group,
// A to Z, each a section headed by its chip with how many live records
// carry it (one counts query for the tab), and "See all" to search's
// `?tag=`. Read from the device's copy (live, so it works offline and
// follows another device's change). It manages nothing: rename, color,
// merge and delete stay on the settings Tags page. The easy roles have no
// Planner tabs, so they land on Upcoming.

export const meta = () => [{ title: "Tags · Planner · Caretook" }];

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  const group = getGroup(context);
  if (group.easyRole) throw redirect(appUrls.planner(groupId));
  const { db } = context.get(sessionContext);
  const [tags, uses] = await Promise.all([
    readRows<TagRow>(db, tagsQuery(groupId)),
    readRows<TagUseRow>(db, groupTagUsesQuery(groupId)),
  ]);
  return { tags, uses };
}

export default function PlannerTags({ loaderData, params }: Route.ComponentProps) {
  const { groupId } = params;
  const tags = useGroupTags(groupId, loaderData.tags);
  const uses = useGroupTagUses(groupId, loaderData.uses);

  return (
    <Page data-planner-tags="">
      <PlannerHeader view="tags" />
      {tags.length ? (
        <div className="space-y-5" data-tags-tab="">
          {tags.map((t) => (
            <TagSection key={t.id} tag={t} uses={uses.get(t.id) ?? 0} groupId={groupId} />
          ))}
        </div>
      ) : (
        <EmptyState data-tags-empty="">No tags yet. Add one from any record&rsquo;s Add tag.</EmptyState>
      )}
    </Page>
  );
}
