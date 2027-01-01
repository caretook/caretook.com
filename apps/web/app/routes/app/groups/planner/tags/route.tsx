import type { Route } from "./+types/route";
import type { TagTarget, TagsView } from "@caretook/data/schema";
import type { GroupTagRow } from "~/lib/tags/tags.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { TagItemsContext } from "./TagItems";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { planner } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { redirect, useLocation } from "react-router";
import { useGroupRecordTags } from "~/components/tags";
import { LayoutMenu } from "~/components/settings";
import { EmptyState, Page } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { loadMemberRows } from "~/lib/care-groups/memberNames.sync";
import { saveSettings, useCachedSettings } from "~/lib/app-shell/me";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, toMember } from "~/lib/timeline/timeline.sync";
import { PlannerHeader } from "../PlannerHeader";
import { tagsFilterBar } from "../plannerFilters";
import { onlyQueryChanged, plannerQueryOf } from "../upcomingFilters";
import { TagItems } from "./TagItems";
import { TagSection } from "./TagSection";
import { parseTagsTabFilters } from "./tagsTabFilters";
import { loadTagsTab, useTagsTab } from "./useTagsTab";

// Shared by web + native. The Planner's Tags tab: every tag of the group,
// A to Z, each a section headed by its chip with how many live records
// carry it, its first five in search's rows (`TagItems`), and "See all n" to
// search's `?tag=` past those. Read from the device's copy (`useTagsTab`:
// live, so it works offline and follows another device's change). It
// manages nothing: rename, color, merge and delete stay on the settings
// Tags page; the rows' own tag control untags. The bar's box keeps the tags
// whose name it names, as typed, and its Show (`?kind=`) one kind of record.
// View options picks the rows' layout, Condensed (the default) or Full, for
// entries and providers (`tagsView`, the tab's own setting). The easy roles
// have no Planner tabs, so they land on Upcoming.

export const meta = () => {
  const t = textOf(planner);
  return [{ title: pageTitle(t("tabs.tags"), t("title")) }];
};

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const { groupId } = params;
  const group = getGroup(context);
  if (group.easyRole) throw redirect(appUrls.planner(groupId));
  const { db } = context.get(sessionContext);
  const { search } = new URL(request.url);
  const { kind } = parseTagsTabFilters(search);
  const [tab, memberRows] = await Promise.all([
    loadTagsTab(db, groupId, { q: plannerQueryOf(search), kind }),
    loadMemberRows(db, groupId),
  ]);
  return { kind, memberRows, ...tab };
}

/** The live reads follow every change and the text; only a new kind reruns the loader. */
export function shouldRevalidate({
  formMethod,
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod) return false;
  if (onlyQueryChanged(currentUrl, nextUrl)) return false;
  return defaultShouldRevalidate;
}

const NO_TAGS: GroupTagRow[] = [];

export default function PlannerTags({ loaderData, params }: Route.ComponentProps) {
  const { groupId } = params;
  const { kind } = loaderData;
  const group = useGroup();
  const t = useText(planner);
  const words = useWords();
  // The box filters as you type; the URL follows (see `SearchFilterBar`).
  const urlQuery = plannerQueryOf(useLocation().search);
  const [text, setText] = useState(urlQuery);
  const { groups, rows } = useTagsTab(groupId, loaderData, { q: text, kind });
  const context = useItemsContext(groupId, group, loaderData.memberRows);
  const [view, setView] = useTagsView(group.userId);
  const listed = groups.reduce((sum, group) => sum + group.items.length, 0);
  const bar = tagsFilterBar({ value: text, urlQuery, onChange: setText }, kind, listed, words);
  const filtered = Boolean(text.trim()) || kind !== "all";

  return (
    <Page width="frame" data-planner-tags="">
      <PlannerHeader view="tags" bar={bar} actions={<LayoutMenu view={view} onChange={setView} />} />
      {groups.length ? (
        <div className="space-y-5" data-tags-tab="">
          {groups.map(({ tag, total, items }) => (
            <TagSection key={tag.id} tag={tag} uses={total} groupId={groupId} kind={kind}>
              <TagItems items={items} context={{ ...context, rows, view }} />
            </TagSection>
          ))}
        </div>
      ) : filtered ? (
        <EmptyState data-tags-empty="">{t("tagsTab.noMatch")}</EmptyState>
      ) : (
        <EmptyState data-tags-empty="">{t("tagsTab.none")}</EmptyState>
      )}
    </Page>
  );
}

/**
 * The tab's Condensed/Full layout (`tagsView`, apart from the timeline's and
 * the providers list's), read live from the settings store, so a change shows
 * at once; offline it's saved on the next online visit (`saveSettings`).
 */
function useTagsView(userId: string) {
  const current = useCachedSettings(userId).tagsView;
  const changeView = (next: TagsView) => {
    saveSettings(userId, { tagsView: next }).catch(() => undefined);
  };
  return [current, changeView] as const;
}

/** What every tag's rows share, read once for the tab: tags per kind, members, passes, units. */
function useItemsContext(
  groupId: string,
  group: ReturnType<typeof useGroup>,
  initialMembers: MemberRow[],
): Omit<TagItemsContext, "rows" | "view"> {
  const byKind: Record<TagTarget, Map<string, GroupTagRow[]>> = {
    entry: useGroupRecordTags(groupId, "entry"),
    todo: useGroupRecordTags(groupId, "todo"),
    provider: useGroupRecordTags(groupId, "provider"),
    medication: useGroupRecordTags(groupId, "medication"),
  };
  const former = useText(planner)("names.former");
  const mq = membersQuery(groupId);
  const memberRows = useLiveQuery<MemberRow>(mq.sql, mq.params, initialMembers);
  const members = useMemo(() => new Map(memberRows.map((row) => [row.user_id, toMember(row)])), [memberRows]);
  return {
    groupId,
    canWrite: group.canWrite,
    units: useCachedSettings(group.userId).units,
    passes: useSchedulePasses(groupId),
    tagsOf: (type, id) => byKind[type].get(id) ?? NO_TAGS,
    nameOf: (userId) => members.get(userId)?.name ?? former,
    imageOf: (userId) => members.get(userId)?.image ?? null,
    now: new Date(),
    timeZone: group.recipient?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
