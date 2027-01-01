import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { currentAppOffer } from "~/lib/app-shell/appOffer";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { appInstalledSoon } from "~/lib/app-shell/installedApp";
import { AppPush } from "../AppPush";

// Shared by web + native; client-only. `setup/app-ready`: the app, offered again after the last step to the
// person who set a group up on the web. Where there is nothing to offer it goes on to the timeline.

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const offer = currentAppOffer();
  if (!offer) throw redirect(appUrls.timeline(params.groupId));
  return { offer, installed: await appInstalledSoon() };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SetupAppReady({ loaderData }: Route.ComponentProps) {
  return <AppPush {...loaderData} after onward={appUrls.timeline(useGroup().id)} />;
}
