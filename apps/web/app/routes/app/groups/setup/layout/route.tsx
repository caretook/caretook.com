import type { Route } from "./+types/route";

import { Link, Outlet, redirect, useLocation } from "react-router";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { Button, LINK, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { readSetupFacts, useSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { setsUpGroup, setupOpened } from "~/lib/app-shell/groupSetup";
import { useInstallWay } from "~/lib/app-shell/install";
import { cachedSettings, saveSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { nextSetupPage, onInstall, onTryJot, setupPageAt } from "./setupPages";
import { SetupProgress } from "./SetupProgress";
import { jot, setup } from "@caretook/data/i18n";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

// Shared by web + native; client-only. `/app/groups/:groupId/setup/<step>`:
// the setup pages of a group, for the person who sets it up (its earliest
// member, while an owner; `lib/app-shell/groupSetup.ts`). Anyone else, or a
// role that can't write, is sent to the Timeline. Opening it records
// `opened` for the group on the account (offline, it's pending), so the
// first-open redirect never comes back and leaving any way counts as Later.
// The frame: the step's heading, progress, the step's page, then Later and
// Next. The last step's Next goes to Try Jot, which is no step (no progress of
// its own); its Next goes to the install page when this device can install the
// app, else the Timeline. The install page is no step either: its Next, as
// every Later, reaches the Timeline.

export const meta = () => [{ title: pageTitle(textOf(setup)("meta.setup")) }];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const timeline = appUrls.timeline(group.id);
  if (!group.canWrite) throw redirect(timeline);
  const { db } = context.get(sessionContext);
  const { setup } = await readSetupFacts(db, group.id, group.userId);
  if (!setsUpGroup({ userId: group.userId, role: group.role, facts: setup })) throw redirect(timeline);
  if (!setupOpened(cachedSettings(group.userId).groupSetup, group.id))
    void saveSettings(group.userId, { groupSetup: { [group.id]: { opened: true } } }).catch(() => undefined);
  return { facts: setup };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SetupLayout({ loaderData }: Route.ComponentProps) {
  const { id: groupId, userId } = useGroup();
  const live = useSetupFacts(groupId, userId);
  const facts = live?.setup ?? loaderData.facts;
  const t = useText(setup);
  const tryJotText = useText(jot);
  const { pathname } = useLocation();
  const current = setupPageAt(pathname);
  const tryJot = onTryJot(pathname, groupId);
  const canInstall = useInstallWay() !== null;
  const next = current && nextSetupPage(current);
  const title = tryJot
    ? tryJotText("tryJot.title")
    : onInstall(pathname, groupId)
      ? t("install.title")
      : current && t(`steps.${current}.title`);
  const timeline = appUrls.timeline(groupId);
  const afterJot = tryJot && canInstall ? appUrls.setupInstall(groupId) : timeline;
  const afterSteps = current ? appUrls.setupJot(groupId) : afterJot;
  return (
    <Page data-setup-page={current ?? ""}>
      {title && (
        <PageHeader title={title} description={current ? t(`steps.${current}.description`) : undefined} />
      )}
      <SetupProgress groupId={groupId} facts={facts} current={current} />
      <Outlet />
      {tryJot && (
        <p>
          <Link to={appUrls.jotHelp(groupId)} className={LINK} data-setup-jot="">
            {t("frame.jotHelp", { jot: JOT })}
          </Link>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button to={timeline} variant="ghost" data-setup-later="">
          {t("frame.later")}
        </Button>
        <Button to={next ? appUrls.setup(groupId, next) : afterSteps} variant="primary" data-setup-next="">
          {t("frame.next")}
        </Button>
      </div>
    </Page>
  );
}
