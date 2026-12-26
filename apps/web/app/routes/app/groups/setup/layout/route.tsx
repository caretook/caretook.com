import type { Route } from "./+types/route";

import { Outlet, redirect, useLocation } from "react-router";
import { HelpPageLink } from "~/components/shell";
import { Button, Page, PageHeader } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { readSetupFacts, useSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import { inInstalledApp, setsUpGroup, setupOpenedHere } from "~/lib/app-shell/groupSetup";
import { useInstallWay } from "~/lib/app-shell/install";
import { cachedSettings, saveSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { nextSetupPage, onInstall, setupPageAt } from "./setupPages";
import { SetupProgress } from "./SetupProgress";
import { setup } from "@caretook/data/i18n";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";

// Shared by web + native; client-only. `/app/groups/:groupId/setup/<step>`:
// the setup pages of a group, for the person who sets it up (its earliest
// member, while an owner; `lib/app-shell/groupSetup.ts`). Anyone else, or a
// role that can't write, is sent to the Timeline. Opening it records
// `opened` for the group on the account, and in the installed app
// `openedInApp` too (offline, they're pending), so the first-open redirect
// never comes back and leaving any way counts as Later.
// The frame: the page's heading with Later ("Skip for now") in its actions,
// progress, the step's page, then Next, which names the step it opens. The
// last step's Next goes to the install page when this device can install the
// app, else the Timeline. The install page is no step: its Next, as every
// Later, reaches the Timeline.

export const meta = () => [{ title: pageTitle(textOf(setup)("meta.setup")) }];

export async function clientLoader({ context }: Route.ClientLoaderArgs) {
  const group = getGroup(context);
  const timeline = appUrls.timeline(group.id);
  if (!group.canWrite) throw redirect(timeline);
  const { db } = context.get(sessionContext);
  const { setup } = await readSetupFacts(db, group.id, group.userId);
  if (!setsUpGroup({ userId: group.userId, role: group.role, facts: setup })) throw redirect(timeline);
  const inApp = inInstalledApp();
  if (!setupOpenedHere(cachedSettings(group.userId).groupSetup, group.id, inApp)) {
    const entry = { opened: true as const, ...(inApp && { openedInApp: true as const }) };
    void saveSettings(group.userId, { groupSetup: { [group.id]: entry } }).catch(() => undefined);
  }
  return { facts: setup };
}

export { shouldRevalidate } from "~/lib/core/revalidate";

export default function SetupLayout({ loaderData }: Route.ComponentProps) {
  const { id: groupId, userId, displayName } = useGroup();
  const live = useSetupFacts(groupId, userId);
  const facts = live?.setup ?? loaderData.facts;
  const t = useText(setup);
  const { pathname } = useLocation();
  const current = setupPageAt(pathname);
  const canInstall = useInstallWay() !== null;
  const next = current && nextSetupPage(current);
  const name = { name: displayName };
  const title = onInstall(pathname, groupId)
    ? t("install.title")
    : current && t(`steps.${current}.title`, name);
  const timeline = appUrls.timeline(groupId);
  const afterSteps = current && canInstall ? appUrls.setupInstall(groupId) : timeline;
  return (
    <Page data-setup-page={current ?? ""}>
      {title && (
        <PageHeader
          title={title}
          description={current ? t(`steps.${current}.description`, name) : undefined}
          actions={
            <Button to={timeline} variant="ghost" size="sm" data-setup-later="">
              {t("frame.later")}
            </Button>
          }
        />
      )}
      <SetupProgress groupId={groupId} facts={facts} current={current} />
      {current && <HelpPageLink page="setup" />}
      <Outlet />
      <div className="flex items-center justify-end gap-3 pt-2">
        <Button to={next ? appUrls.setup(groupId, next) : afterSteps} variant="primary" data-setup-next="">
          {next ? t("frame.nextStep", { step: t(`steps.${next}.label`) }) : t("frame.next")}
        </Button>
      </div>
    </Page>
  );
}
