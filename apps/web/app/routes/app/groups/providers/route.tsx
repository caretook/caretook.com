import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { GroupRow } from "~/lib/timeline/timeline.sync";

import type { ProvidersOutlet } from "./providerSheet";

import { importText, providers as providersText } from "@caretook/data/i18n";
import { activeTag } from "@caretook/data/schema";
import { Import } from "lucide-react";
import { useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { LayoutMenu } from "~/components/settings";
import { useGroupRecordTags, useGroupTags } from "~/components/tags";
import { PagePrint } from "~/components/print/controls";
import { Button, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { isFirstLoad } from "~/lib/core/revalidate";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { directoryChoices, directoryList, parseDirectoryFilters } from "~/lib/providers/providerDirectory";
import { peopleList } from "~/lib/providers/peopleList";
import { useGroupPeople } from "~/lib/providers/useGroupPeople";
import { loadMemberDetailRows } from "~/lib/care-groups/members.sync";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { PROVIDER_SHEET_STATE } from "~/lib/providers/providerSheetLink";
import { sessionContext } from "~/lib/auth/session";
import { useLiveQuery } from "~/lib/sync";
import { loadHomeAddressRows } from "~/lib/profiles/homeAddress.sync";
import { useHomePlace } from "~/lib/profiles/homePlace";
import { placeNameMap } from "~/lib/providers/providerPlaces";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { myGroupsQuery, readRows } from "~/lib/timeline/timeline.sync";
import { DirectoryFilterRow, kindSearchWords } from "./DirectoryFilters";
import { DirectoryResults } from "./DirectoryResults";
import { onlyProviderSheetChanged } from "./providerSheetGuard";
import { useProvidersView } from "./useProvidersView";

// Shared by web + native. The group's provider directory, read from the
// device's local copy (live, so it works offline and follows other members'
// changes), as one list A to Z: people and places, the group's members and the care
// recipient's home among them. Search (`?q=`), people or places alone (`?tab=`), the kinds (`?type=`, repeated) and the
// tags (`?tag=`, repeated) live in the URL (the search box, then the filter sheet for the rest); the list is filtered and ordered
// on the device (`lib/providers/providerDirectory.ts`).

export const meta = () => [{ title: pageTitle(textOf(providersText)("title")) }];

/** The care booklet's sheets the header's Print ticks. */
const PROVIDER_SHEETS = ["providers", "contacts", "visit-notes"];

/**
 * Every provider in the group (not deleted), its members, the home's address, and the
 * user's groups (for "Import from another group"): the first render's rows, before the live
 * queries take over.
 */
export async function clientLoader({ params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const [rows, memberRows, groups, addressRows] = await Promise.all([
    readRows<ProviderRow>(db, providersQuery(params.groupId)),
    loadMemberDetailRows(db, params.groupId),
    readRows<GroupRow>(db, myGroupsQuery(db.userId)),
    loadHomeAddressRows(db, params.groupId),
  ]);
  return { rows, memberRows, groups, addressRows };
}

/**
 * The live query already follows every change, and the filters are applied
 * on the device, so a new search or filter (same path), a save in a sheet,
 * or opening and closing a sheet over the list doesn't rerun the loader.
 * Anything else (another group) does.
 */
export function shouldRevalidate({
  formMethod,
  currentUrl,
  nextUrl,
  nextParams,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod) return false;
  if (isFirstLoad()) return true;
  if (currentUrl.pathname === nextUrl.pathname) return false;
  if (nextParams.groupId && onlyProviderSheetChanged(nextParams.groupId, currentUrl, nextUrl)) return false;
  return defaultShouldRevalidate;
}

export default function Providers({ loaderData, params }: Route.ComponentProps) {
  const { groupId } = params;
  const t = useText(providersText);
  const importing = useText(importText);
  const words = useWords();
  const group = useGroup();
  const { search } = useLocation();
  const filters = parseDirectoryFilters(search);

  const query = providersQuery(groupId);
  const rows = useLiveQuery<ProviderRow>(query.sql, query.params, loaderData.rows);
  const providers = useMemo(() => toProviders(rows), [rows]);
  const names = useMemo(() => placeNameMap(providers), [providers]);
  const people = useGroupPeople(groupId, loaderData.memberRows, providers);
  const listed = useMemo(() => peopleList(people, providers), [people, providers]);
  const mine = myGroupsQuery(group.userId);
  const groups = useLiveQuery<GroupRow>(mine.sql, mine.params, loaderData.groups);
  const canImport = group.canWrite && groups.some((g) => g.id !== groupId);
  // Tags: the rows' chips, and the filter (an unknown or deleted tag is none).
  const tags = useGroupTags(groupId);
  const recordTags = useGroupRecordTags(groupId, "provider");
  const chosenTags = filters.tags.flatMap((id) => activeTag(id, tags)?.id ?? []);
  // Condensed rows or the fuller items: the viewer's own setting (B-909).
  const [view, setView] = useProvidersView(group.userId);

  // The box filters as you type; the URL follows (see `SearchFilterBar`).
  const [text, setText] = useState(filters.q);
  const home = useHomePlace(groupId, loaderData.addressRows);
  const { side } = filters;
  const shown = { side, q: text, types: filters.types, tags: chosenTags };
  const looked = { tags: recordTags, home, kindWords: kindSearchWords(t, words) };
  const list = directoryList(listed, shown, looked);

  return (
    <Page width="frame">
      <PageHeader
        title={t("title")}
        {...sectionAccent("providers", { easy: group.easyRole })}
        actions={
          <>
            {canImport && (
              <Button
                size="sm"
                variant="ghost"
                icon={Import}
                label={importing("action")}
                to={appUrls.importProviders(groupId, search)}
                state={PROVIDER_SHEET_STATE}
                prefetch="render"
                preventScrollReset
                data-import-providers=""
              />
            )}
            <PagePrint sheets={PROVIDER_SHEETS} />
          </>
        }
        add={
          group.canWrite && {
            label: t("directory.add"),
            to: appUrls.newProvider(groupId, { search }),
            state: PROVIDER_SHEET_STATE,
            // Loaded ahead, so the sheet opens offline too.
            prefetch: "render",
            preventScrollReset: true,
            "data-add-provider": "",
          }
        }
      />

      <DirectoryFilterRow
        side={side}
        value={text}
        urlQuery={filters.q}
        onChange={setText}
        types={filters.types}
        tags={chosenTags}
        groupTags={tags}
        count={list.count}
        available={() => directoryChoices(listed, shown, looked)}
        // View options ends the search row, after Filter, as on the timeline.
        trailing={<LayoutMenu view={view} onChange={setView} />}
      />

      <DirectoryResults
        side={side}
        total={listed.length + (home ? 1 : 0)}
        list={list}
        placesById={names}
        text={text}
        types={filters.types}
        tagged={chosenTags.length > 0}
        recordTags={recordTags}
        view={view}
      />

      <Outlet context={{ providers } satisfies ProvidersOutlet} />
    </Page>
  );
}
