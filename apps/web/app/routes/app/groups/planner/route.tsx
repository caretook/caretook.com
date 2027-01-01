import { entryPage, planner } from "@caretook/data/i18n";
import { TAG_PARAM } from "@caretook/data/schema";
import { PageBack } from "~/components/shell";
import { Page, PageHeader } from "~/components/ui";
import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { useState } from "react";
import { useLocation } from "react-router";
import { useMemberLookOf } from "~/lib/care-groups/useMemberLooks";
import { ShowOnlyContext } from "~/components/entry";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { formatOrList } from "~/lib/core/format";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadUpcoming } from "./loadUpcoming";
import { PlannerHeader } from "./PlannerHeader";
import { upcomingFilterBar } from "./plannerFilters";
import {
  emptyUpcomingText,
  onlyQueryChanged,
  parseUpcomingFilters,
  plannerQueryOf,
  upcomingShowOnly,
} from "./upcomingFilters";
import { UpcomingList } from "./UpcomingList";
import { useUpcomingData } from "./useUpcomingData";

// Shared by web + native. The Planner section's Upcoming tab:
// appointments (future events), with due doses and dated
// todos merged in by day, read from the device's local
// copy (live, so it works offline and follows other members' changes). What
// counts as upcoming is worked out from the clock (`lib/appointments/upcoming`), never
// stored. `?kind=event` (events only), `?show=todos` (todos only), `?author=`
// (any of several, set from a row's avatar), `?who=` (Assigned to), `?tag=` (any
// of several, events and todos alike) and the search box's `?q=` filter it;
// `?subtasks=own` lists each dated todo on its own row. A row's kind icon and
// avatar keep the other filters (`upcomingShowOnly`).
// For the easy roles it's the list alone, read-only: no Add, tabs, filters
// or row menus (they tick only their own todos), under a link back to the
// timeline, as they have no tab bar.

export const meta = () => [{ title: pageTitle(textOf(planner)("title")) }];

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const { db } = context.get(sessionContext);
  // The easy roles have no filters: a typed one is ignored.
  const filters = parseUpcomingFilters(group.easyRole ? "" : new URL(request.url).search);
  return { ...filters, ...(await loadUpcoming(db, params.groupId, filters)) };
}

/** The live queries follow every change and the text; only a new filter or another page reruns the loader. */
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

export default function Planner({ loaderData, params }: Route.ComponentProps) {
  const { show, authors, tags, view, who } = loaderData;
  const { groupId } = params;
  const { easyRole } = useGroup();
  const t = useText(planner);
  const page = useText(entryPage);
  const words = useWords();
  // The box filters as you type; the URL follows (see `SearchFilterBar`). The easy roles have no box.
  const urlQuery = plannerQueryOf(useLocation().search);
  const [typed, setText] = useState(urlQuery);
  const text = easyRole ? "" : typed;
  const data = useUpcomingData({ groupId, show, authors, tags, view, who, q: text, initial: loaderData });
  const lookOf = useMemberLookOf();
  const person = (userId: string) => ({
    userId,
    name: data.nameOf(userId),
    image: data.imageOf(userId),
    look: lookOf(userId),
  });
  const chosen = authors.map(person);
  const names = (named: readonly { name: string }[]) =>
    named.length
      ? formatOrList(
          named.map((n) => n.name),
          words.language,
        )
      : null;

  return (
    <Page width="frame" data-planner>
      {easyRole ? (
        <>
          <PageBack to={appUrls.timeline(groupId)} label={page("back.timeline")} className="min-h-11" />
          <PageHeader title={t("title")} />
        </>
      ) : (
        <PlannerHeader
          view="upcoming"
          bar={upcomingFilterBar(
            { value: text, urlQuery, onChange: setText },
            { show, who, view },
            data.members.map((m) => person(m.userId)),
            chosen,
            data.tags,
            data.chosenTags,
            data.count,
            () => ({ [TAG_PARAM]: data.availableTags() }),
            words,
          )}
        />
      )}
      <ShowOnlyContext.Provider value={upcomingShowOnly}>
        <UpcomingList
          data={data}
          groupId={groupId}
          label={t("list.upcoming")}
          empty={emptyUpcomingText(show, names(chosen), text, names(data.chosenTags), who, words)}
          readOnly={easyRole}
        />
      </ShowOnlyContext.Provider>
    </Page>
  );
}
