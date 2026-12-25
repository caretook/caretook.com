import type { Route } from "./+types/route";

import { TAG_PARAM } from "@caretook/data/schema";
import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";
import { AUTHOR_PARAM, KIND_PARAM, QUERY_PARAM } from "~/lib/timeline/timelineFilters";

// Shared by web + native. `planner/past`: the old Past tab (B-3625). Past
// events are on the Timeline and done todos in Todos, so a bookmark or an old
// link lands on the Timeline showing events only, its people, tags and text kept.

export function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const old = new URL(request.url).searchParams;
  const search = new URLSearchParams({ [KIND_PARAM]: "event" });
  for (const param of [AUTHOR_PARAM, QUERY_PARAM, TAG_PARAM])
    for (const value of old.getAll(param)) search.append(param, value);
  throw redirect(appUrls.timeline(getGroup(context).id, search));
}

export default function OldPastTab() {
  return null;
}
