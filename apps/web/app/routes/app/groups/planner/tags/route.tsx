import type { Route } from "./+types/route";
import type { TagTarget } from "@caretook/data/schema";
import type { GroupTagRow } from "~/lib/tags/tags.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { TagItemsContext } from "./TagItems";

import { useMemo } from "react";
import { redirect } from "react-router";
import { useGroupRecordTags } from "~/components/tags";
import { EmptyState, Page } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { useCachedSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, toMember } from "~/lib/timeline/timeline.sync";
import { PlannerHeader } from "../PlannerHeader";
import { TagItems } from "./TagItems";
import { TagSection } from "./TagSection";
import { loadTagsTab, useTagsTab } from "./useTagsTab";

// Shared by web + native. The Planner's Tags tab: every tag of the group,
// A to Z, each a section headed by its chip with how many live records
// carry it, its first five in search's rows (`TagItems`), and "See all n" to
// search's `?tag=` past those. Read from the device's copy (`useTagsTab`:
// live, so it works offline and follows another device's change). It
// manages nothing: rename, color, merge and delete stay on the settings
// Tags page; the rows' own tag control untags. The easy roles have no
// Planner tabs, so they land on Upcoming.

export const meta = () => [{ title: "Tags · Planner · Caretook" }];

export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  const group = getGroup(context);
  if (group.easyRole) throw redirect(appUrls.planner(groupId));
  const { db } = context.get(sessionContext);
  return loadTagsTab(db, groupId);
}

const NO_TAGS: GroupTagRow[] = [];
const NO_MEMBERS: MemberRow[] = [];

export default function PlannerTags({ loaderData, params }: Route.ComponentProps) {
  const { groupId } = params;
  const group = useGroup();
  const { groups, rows } = useTagsTab(groupId, loaderData);
  const context = useItemsContext(groupId, group);

  return (
    <Page data-planner-tags="">
      <PlannerHeader view="tags" />
      {groups.length ? (
        <div className="space-y-5" data-tags-tab="">
          {groups.map(({ tag, total, items }) => (
            <TagSection key={tag.id} tag={tag} uses={total} groupId={groupId}>
              <TagItems items={items} context={{ ...context, rows }} />
            </TagSection>
          ))}
        </div>
      ) : (
        <EmptyState data-tags-empty="">No tags yet. Add one from any record&rsquo;s Add tag.</EmptyState>
      )}
    </Page>
  );
}

/** What every tag's rows share, read once for the tab: tags per kind, members, passes, units. */
function useItemsContext(groupId: string, group: ReturnType<typeof useGroup>): Omit<TagItemsContext, "rows"> {
  const byKind: Record<TagTarget, Map<string, GroupTagRow[]>> = {
    entry: useGroupRecordTags(groupId, "entry"),
    todo: useGroupRecordTags(groupId, "todo"),
    provider: useGroupRecordTags(groupId, "provider"),
    medication: useGroupRecordTags(groupId, "medication"),
  };
  const mq = membersQuery(groupId);
  const memberRows = useLiveQuery<MemberRow>(mq.sql, mq.params, NO_MEMBERS);
  const members = useMemo(() => new Map(memberRows.map((row) => [row.user_id, toMember(row)])), [memberRows]);
  return {
    groupId,
    canWrite: group.canWrite,
    units: useCachedSettings(group.userId).units,
    passes: useSchedulePasses(groupId),
    tagsOf: (type, id) => byKind[type].get(id) ?? NO_TAGS,
    nameOf: (userId) => members.get(userId)?.name ?? "Former member",
    imageOf: (userId) => members.get(userId)?.image ?? null,
    now: new Date(),
    timeZone: group.recipient?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
