import { planner } from "@caretook/data/i18n";
import { Page } from "~/components/ui";
import type { Route } from "./+types/route";
import type { ShouldRevalidateFunctionArgs } from "react-router";

import { useState } from "react";
import { useLocation } from "react-router";
import { useMemberLookOf } from "~/lib/care-groups/useMemberLooks";
import { OlderEntries, ShowOnlyContext } from "~/components/entry";
import { getGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sessionContext } from "~/lib/auth/session";
import { formatOrList } from "~/lib/core/format";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { AUTHOR_PARAM } from "~/lib/timeline/timelineFilters";
import { loadPast } from "../loadUpcoming";
import { PlannerHeader } from "../PlannerHeader";
import { pastFilterBar } from "../plannerFilters";
import {
  emptyPastText,
  onlyQueryChanged,
  parseUpcomingFilters,
  pastEndText,
  pastShowOnly,
  plannerQueryOf,
} from "../upcomingFilters";
import { UpcomingList } from "../UpcomingList";
import { usePastEvents } from "../useUpcomingData";

// Shared by web + native. The Planner's Past tab: past events, newest first,
// cancelled ones included, paged like the timeline, and done todo trees on the
// day they were completed among them. Upcoming's Show (`?kind=event`, events
// only; `?show=todos`, todos only), `?author=` (the filter sheet's By, or a
// card's initials; it hides the todos) and `?tag=` (a chip carried from
// Upcoming), each any of several, and the search box's `?q=` filter it.

export const meta = () => [{ title: pageTitle(textOf(planner)("tabs.past")) }];

export async function clientLoader({ request, params, context }: Route.ClientLoaderArgs) {
  getGroup(context);
  const { db } = context.get(sessionContext);
  const { search } = new URL(request.url);
  const { show, authors, tags } = parseUpcomingFilters(search);
  const filters = { show, authors, tags };
  return { ...filters, ...(await loadPast(db, params.groupId, filters, plannerQueryOf(search))) };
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

export default function PastEvents({ loaderData, params }: Route.ComponentProps) {
  const { show, authors, tags } = loaderData;
  const { groupId } = params;
  const t = useText(planner);
  const words = useWords();
  // The box filters as you type; the URL follows (see `SearchFilterBar`).
  const urlQuery = plannerQueryOf(useLocation().search);
  const [text, setText] = useState(urlQuery);
  const data = usePastEvents({ groupId, show, authors, tags, q: text, initial: loaderData });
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
  const bar = pastFilterBar(
    { value: text, urlQuery, onChange: setText },
    show,
    data.members.map((m) => person(m.userId)),
    chosen,
    data.pastTags,
    data.count,
    () => ({ [AUTHOR_PARAM]: data.availableAuthors() }),
    words,
  );

  return (
    <Page width="frame" data-past-events>
      <PlannerHeader view="past" bar={bar} />
      <ShowOnlyContext.Provider value={pastShowOnly}>
        <UpcomingList
          data={data}
          groupId={groupId}
          label={t("list.past")}
          empty={emptyPastText(names(chosen), text, names(data.pastTags), show, words)}
        >
          <OlderEntries
            hasOlder={data.hasOlder}
            loading={data.loadingOlder}
            empty={data.sections.length === 0}
            onLoadOlder={data.loadOlder}
            endText={pastEndText(show, words)}
          />
        </UpcomingList>
      </ShowOnlyContext.Provider>
    </Page>
  );
}
