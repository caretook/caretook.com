import type { Route } from "./+types/route";

import { redirect } from "react-router";
import { currentAppOffer } from "~/lib/app-shell/appOffer";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { appInstalledSoon } from "~/lib/app-shell/installedApp";
import { AppPush } from "./AppPush";

// Shared by web + native; client-only. `setup/app`: the app, offered before the first step to the person
// setting a group up on the web. Where there is nothing to offer (the app itself, the demo, a phone whose store
// has no page of ours, a computer while no store has one) it goes on to the first step.

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const offer = currentAppOffer();
  if (!offer) throw redirect(appUrls.setup(params.groupId));
  return { offer, installed: await appInstalledSoon() };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SetupApp({ loaderData }: Route.ComponentProps) {
  return <AppPush {...loaderData} after={false} onward={appUrls.setup(useGroup().id)} />;
}
