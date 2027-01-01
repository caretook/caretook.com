import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";

// Shared by web + native. `/app/groups/:groupId/welcome`: the address of a page that is gone (an invited
// member's first open is the timeline), so an old link or bookmark opens the timeline.

export function clientLoader({ params }: Route.ClientLoaderArgs) {
  throw redirect(appUrls.timeline(params.groupId));
}

export default function OldWelcome() {
  return null;
}
