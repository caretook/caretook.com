import type { Route } from "./+types/route";

import { InstallSteps } from "~/components/install";
import { INSTALL_TITLE } from "~/components/install/installCopy";
import { Button, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { requireInvited } from "../requireInvited";

// Shared by web + native; client-only. `/app/groups/:groupId/welcome/install`:
// the welcome's last page, for every role, how to put Caretook on this device's
// home screen (`useAfterWelcome` comes here only when the device can install
// it). Next reaches the Timeline.

export const meta = () => [{ title: `${INSTALL_TITLE} · Caretook` }];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  await requireInvited(context);
  return null;
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function WelcomeInstall() {
  const { id } = useGroup();
  return (
    <Page>
      <PageHeader title={INSTALL_TITLE} />
      <InstallSteps />
      <div className="flex justify-end pt-2">
        <Button to={appUrls.timeline(id)} variant="primary" data-welcome-next="">
          Next
        </Button>
      </div>
    </Page>
  );
}
