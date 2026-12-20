import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";

// Shared by web + native. `…/profile/allergies`: the old allergies sheet. Each
// allergy has its own sheet now, so a bookmark or an old link lands on the
// profile at its Allergies band.

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  throw redirect(appUrls.profileAllergies(getGroup(context).id));
}

export default function OldAllergiesSheet() {
  return null;
}
