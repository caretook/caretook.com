import type { Route } from "./+types/route";

import { isManagerRole } from "@caretook/data/permissions";
import { setup } from "@caretook/data/i18n";
import { useState } from "react";
import { InstallSteps } from "~/components/install";
import { Button, Page, PageHeader, TITLE_SUB } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { timelineWelcome } from "~/lib/app-shell/gettingStarted";
import { useGroup } from "~/lib/app-shell/group";
import { setupOpened } from "~/lib/app-shell/groupSetup";
import { useInstallWay } from "~/lib/app-shell/install";
import { cachedSettings, saveSettings } from "~/lib/app-shell/me";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { SETUP_FLOW_MARK } from "~/lib/app-shell/setupFlow";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { requireInvited } from "./requireInvited";

// Shared by web + native; client-only. `/app/groups/:groupId/welcome`: what a
// member who didn't set the group up can do, by role, and on a device that can
// install the app, how to; once shown in a visit the install part stays, so
// accepting the prompt says there's nothing left to do. Next goes to the Timeline.
// Opening it records `opened` for the group on the account (offline, it's
// pending), as the setup pages do.

export const meta = () => [{ title: pageTitle(textOf(setup)("meta.welcome")) }];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { id, userId } = await requireInvited(context);
  if (!setupOpened(cachedSettings(userId).groupSetup, id))
    void saveSettings(userId, { groupSetup: { [id]: { opened: true } } }).catch(() => undefined);
  return null;
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function Welcome() {
  const { id, displayName, role, easyRole } = useGroup();
  const t = useText(setup);
  const words = useWords();
  const way = useInstallWay();
  const [installShown, setInstallShown] = useState(false);
  if (way !== null && !installShown) setInstallShown(true);
  const showInstall = installShown || way !== null;
  return (
    <Page data-welcome-page="">
      <PageHeader title={t("welcome.title", { name: displayName })} />
      {/* The loader sends the person who sets the group up away. */}
      <p data-welcome-text="" className={easyRole ? "text-lg" : undefined}>
        {timelineWelcome({ role, setsUp: false }, words)}
      </p>
      {isManagerRole(role) && (
        <div data-welcome-manage="" className="flex flex-wrap gap-2">
          <Button to={appUrls.inviteMember(id)} state={SETUP_FLOW_MARK} variant="secondary">
            {t("welcome.invite")}
          </Button>
          <Button to={appUrls.groupSettings(id)} variant="secondary">
            {t("welcome.settings")}
          </Button>
        </div>
      )}
      {showInstall && (
        <>
          <h2 className={TITLE_SUB}>{t("install.title")}</h2>
          <InstallSteps />
        </>
      )}
      <div className="flex justify-end pt-2">
        <Button to={appUrls.timeline(id)} variant="primary" data-welcome-next="">
          {t("frame.next")}
        </Button>
      </div>
    </Page>
  );
}
