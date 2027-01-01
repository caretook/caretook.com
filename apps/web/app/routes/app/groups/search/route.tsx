import { Page, PageHeader } from "~/components/ui";
import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { search as searchText } from "@caretook/data/i18n";
import { activeTag } from "@caretook/data/schema";
import { useGroupRecordTags, useGroupTags } from "~/components/tags";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { loadSettings } from "~/lib/app-shell/me";
import { findPeriodChoice } from "~/lib/care-periods/periodSearch";
import { recordSearch } from "~/lib/search/recentSearches";
import { loadHomeAddressRows } from "~/lib/profiles/homeAddress.sync";
import { useHomePlace } from "~/lib/profiles/homePlace";
import { parseSearchPage, searchFindsHome, withFound } from "~/lib/search/searchResults";
import { sessionContext } from "~/lib/auth/session";
import { loadSearchPeriods, useSearchPeriods } from "~/lib/care-periods/periodSearch.sync";
import { loadMemberDetailRows } from "~/lib/care-groups/members.sync";
import { searchPeople } from "~/lib/providers/peopleList";
import { useGroupPeopleAlone } from "~/lib/providers/useGroupPeople";
import { parseSearch } from "@caretook/data/domain";
import { loadSearch } from "./loadSearch";
import { RecentSearches } from "./RecentSearches";
import { SearchField } from "./SearchField";
import { SearchFilters } from "./SearchFilters";
import { SearchResults } from "./SearchResults";
import { useSearchPage } from "./useSearchPage";

// Shared by web + native. Search one care group's entries, members, providers,
// medications and todos on the device (`lib/search/search.sync.ts`), offline too. The text
// (`?q=`) and the section shown in full (`?all=`) live in the URL, so Back
// from a result comes back to the same results. A search that's used
// (the field left with it, or one of its results opened) joins this
// device's recent searches, which the empty page offers with a tip. A
// search can be narrowed to one care period (`?period=`) and to one tag
// (`?tag=`); a tag with no text lists everything carrying it.

export const meta = () => [{ title: pageTitle(textOf(searchText)("title")) }];

/** The first results (and the units entries show in, and the care periods to search within), read before the page renders. */
export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const query = parseSearchPage(new URL(request.url).search);
  const [data, settings, periodRows, addressRows, memberRows] = await Promise.all([
    loadSearch(db, params.groupId, query),
    loadSettings(request, db.userId),
    loadSearchPeriods(db, params.groupId),
    loadHomeAddressRows(db, params.groupId),
    loadMemberDetailRows(db, params.groupId),
  ]);
  return { data, units: settings.units, periodRows, addressRows, memberRows };
}

/**
 * The page searches again on the device as the text changes, so a new
 * search (the same path) doesn't rerun the loader. Anything else does.
 */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (currentUrl.pathname === nextUrl.pathname) return false;
  return defaultShouldRevalidate;
}

export default function SearchPage({ loaderData, params }: Route.ComponentProps) {
  const t = useText(searchText);
  const group = useGroup();
  const tags = useGroupTags(params.groupId);
  const { q, period, tag, data, preparing, unavailable } = useSearchPage(
    params.groupId,
    loaderData.data,
    tags,
  );
  const currentTag = activeTag(tag, tags);
  const periods = useSearchPeriods(params.groupId, loaderData.periodRows, group.recipient?.timeZone ?? "UTC");
  const currentPeriod = findPeriodChoice(periods, period);
  // The home is found beside the index, by its name or address. It has no date and no tag, so a care
  // period or a tag leaves it out, as either does a provider without one.
  const home = useHomePlace(params.groupId, loaderData.addressRows);
  const homeFound = !!home && !data.period && !data.tag && searchFindsHome(home, data.q);
  // The group's members are found beside it too, each once with the saved people linked to them.
  const everyone = useGroupPeopleAlone(params.groupId, loaderData.memberRows);
  const providerTags = useGroupRecordTags(params.groupId, "provider");
  const people = data.period
    ? []
    : searchPeople(
        everyone,
        { parsed: parseSearch(data.q), tag: data.tag, matched: new Set(data.linked) },
        providerTags,
      );
  const sections = withFound(data.sections, people.length + (homeFound ? 1 : 0));
  return (
    <Page width="frame" data-search-page>
      <PageHeader title={t("title")} />
      <SearchFilters
        form={
          <SearchField
            groupId={params.groupId}
            urlQuery={q}
            period={currentPeriod?.id ?? null}
            tag={currentTag?.id ?? null}
            label={t("field.label", { name: group.displayName })}
            onUsed={(text) => recordSearch(group.userId, text)}
          />
        }
        text={!!q.trim()}
        periods={periods}
        period={currentPeriod}
        tags={tags}
        tag={currentTag?.id ?? null}
        count={q.trim() || currentTag ? sections.reduce((n, s) => n + s.total, 0) : null}
      />
      {/* Opening a result (any link in them, or an easy role's sheet) uses the search they're for. */}
      <div
        className="space-y-4"
        onClickCapture={(e) => {
          if ((e.target as Element).closest("a, [data-opens-sheet]")) recordSearch(group.userId, data.q);
        }}
      >
        <SearchResults
          data={data}
          sections={sections}
          home={home}
          homeFound={homeFound}
          everyone={everyone}
          memberRows={loaderData.memberRows}
          people={people}
          providerTags={providerTags}
          groupId={params.groupId}
          canWrite={group.canWrite}
          units={loaderData.units}
          preparing={preparing}
          unavailable={unavailable}
        />
      </div>
      {!q.trim() && !currentTag && <RecentSearches groupId={params.groupId} userId={group.userId} />}
    </Page>
  );
}
