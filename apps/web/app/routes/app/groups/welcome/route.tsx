import type { Route } from "./+types/route";

import { setup } from "@caretook/data/i18n";
import { Button, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { timelineWelcome } from "~/lib/app-shell/gettingStarted";
import { useGroup } from "~/lib/app-shell/group";
import { setupOpened } from "~/lib/app-shell/groupSetup";
import { cachedSettings, saveSettings } from "~/lib/app-shell/me";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { requireInvited } from "./requireInvited";
import { useAfterWelcome } from "./useAfterWelcome";

// Shared by web + native; client-only. `/app/groups/:groupId/welcome`: what a
// member who didn't set the group up can do, by role, then Next: to Try Jot
// for a role that logs, else the install page or the Timeline. Opening it records `opened` for the
// group on the account (offline, it's pending), as the setup pages do.

export const meta = () => [{ title: pageTitle(textOf(setup)("meta.welcome")) }];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { id, userId } = await requireInvited(context);
  if (!setupOpened(cachedSettings(userId).groupSetup, id))
    void saveSettings(userId, { groupSetup: { [id]: { opened: true } } }).catch(() => undefined);
  return null;
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function Welcome() {
  const { id, displayName, role, canLog } = useGroup();
  const t = useText(setup);
  const words = useWords();
  const after = useAfterWelcome(id);
  return (
    <Page data-welcome-page="">
      <PageHeader title={t("welcome.title", { name: displayName })} />
      {/* The loader sends the person who sets the group up away. */}
      <p data-welcome-text="">{timelineWelcome({ role, setsUp: false }, words)}</p>
      <div className="flex justify-end pt-2">
        <Button to={canLog ? appUrls.welcomeJot(id) : after} variant="primary" data-welcome-next="">
          {t("frame.next")}
        </Button>
      </div>
    </Page>
  );
}
