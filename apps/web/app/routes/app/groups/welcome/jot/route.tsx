import type { Route } from "./+types/route";

import { Navigate, redirect } from "react-router";
import { jot, setup } from "@caretook/data/i18n";
import { TryJot } from "~/components/quick-entry";
import { Button, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { useGroup } from "~/lib/app-shell/group";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { requireInvited } from "../requireInvited";
import { useAfterWelcome } from "../useAfterWelcome";

// Shared by web + native; client-only. `/app/groups/:groupId/welcome/jot`:
// after the welcome, Jot to try on the group's own records (an easy role gets
// the large box), then the install page or the Timeline. A role that can't log, then or once it syncs in, goes to the Timeline.

export const meta = () => [{ title: pageTitle(textOf(jot)("tryJot.title")) }];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const { id, canLog } = await requireInvited(context);
  if (!canLog) throw redirect(appUrls.timeline(id));
  return null;
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function WelcomeJot() {
  const t = useText(setup);
  const tryJot = useText(jot);
  const { id, canLog, easyRole } = useGroup();
  const after = useAfterWelcome(id);
  if (!canLog) return <Navigate to={appUrls.timeline(id)} replace />;
  return (
    <Page>
      <PageHeader title={tryJot("tryJot.title")} />
      <TryJot size={easyRole ? "lg" : undefined} />
      <div className="flex justify-end pt-2">
        <Button to={after} variant="primary" data-welcome-next="">
          {t("frame.next")}
        </Button>
      </div>
    </Page>
  );
}
