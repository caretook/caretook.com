import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { getGroup } from "~/lib/app-shell/group";

// Shared by web + native. `medications/<tab>/allergies`: the old allergies
// sheet. Allergies are on the profile now, so a bookmark or an old link lands
// there, at its Allergies band.

export function clientLoader({ context }: Route.ClientLoaderArgs) {
  throw redirect(appUrls.profileAllergies(getGroup(context).id));
}

export default function OldAllergiesSheet() {
  return null;
}
