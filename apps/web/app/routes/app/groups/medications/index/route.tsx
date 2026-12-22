import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";

// Shared by web + native. Plain `medications`, typed or cut from a longer
// address: it opens Schedule. (The easy roles never get here: the group
// layout's middleware sends them home first.)

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  throw redirect(appUrls.medicationSchedule(getGroup(context).id));
}

export default function MedicationsIndex() {
  return null;
}
