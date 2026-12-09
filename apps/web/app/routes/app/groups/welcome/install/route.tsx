import type { Route } from "./+types/route";

import { setup } from "@caretook/data/i18n";
import { InstallSteps } from "~/components/install";
import { Button, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { useGroup } from "~/lib/app-shell/group";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { requireInvited } from "../requireInvited";

// Shared by web + native; client-only. `/app/groups/:groupId/welcome/install`:
// the welcome's last page, for every role, how to put Caretook on this device's
// home screen (`useAfterWelcome` comes here only when the device can install
// it). Next reaches the Timeline.

export const meta = () => [{ title: pageTitle(textOf(setup)("install.title")) }];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  await requireInvited(context);
  return null;
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function WelcomeInstall() {
  const t = useText(setup);
  const { id } = useGroup();
  return (
    <Page>
      <PageHeader title={t("install.title")} />
      <InstallSteps />
      <div className="flex justify-end pt-2">
        <Button to={appUrls.timeline(id)} variant="primary" data-welcome-next="">
          {t("frame.next")}
        </Button>
      </div>
    </Page>
  );
}
