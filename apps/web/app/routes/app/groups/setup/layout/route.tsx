import type { Route } from "./+types/route";

import { Outlet, redirect, useLocation } from "react-router";
import { HelpPageLink } from "~/components/shell";
import { Button, Page, PageHeader } from "~/components/ui";
import { useAppOffer } from "~/lib/app-shell/appOffer";
import { appUrls } from "~/lib/app-shell/appUrls";
import { readSetupFacts, useSetupFacts } from "~/lib/app-shell/gettingStarted.sync";
import { getGroup, useGroup } from "~/lib/app-shell/group";
import {
  nextSetupStep,
  setsUpGroup,
  setupOpenedHere,
  setupStepAt,
  setupStepDone,
} from "~/lib/app-shell/groupSetup";
import { inInstalledApp } from "~/lib/app-shell/installWatch";
import { cachedSettings, saveSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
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
// never comes back and leaving any way counts as later.
// The frame: the page's heading, progress, the step's page, then one foot
// button, by whether the step holds anything (live, so an Undo turns it
// back): "Skip, add these any time" while it's empty, then the next step by
// name, or Done on the last; under it the help site's page. After the last step comes the page that offers
// the app, on the web, else the Timeline. The two pages that offer the app
// (`app/`) are no steps: they draw themselves, with no heading or progress here.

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
  const current = setupStepAt(pathname);
  const offersApp = useAppOffer() !== null;
  if (!current) return <Outlet />;
  const next = nextSetupStep(current);
  const name = { name: displayName };
  const after = offersApp ? appUrls.setupAppReady(groupId) : appUrls.timeline(groupId);
  const holds = setupStepDone(current, facts);
  return (
    <Page data-setup-page={current}>
      <PageHeader title={t(`steps.${current}.title`, name)} description={t(`steps.${current}.description`)} />
      <SetupProgress groupId={groupId} facts={facts} current={current} />
      <Outlet />
      <div className="flex items-center justify-end gap-3 pt-2">
        <Button
          to={next ? appUrls.setup(groupId, next) : after}
          variant={holds ? "primary" : "outlined"}
          data-setup-next={holds ? "next" : "skip"}
        >
          {!holds
            ? t("frame.skip")
            : next
              ? t("frame.nextStep", { step: t(`steps.${next}.label`) })
              : t("frame.done")}
        </Button>
      </div>
      <HelpPageLink page="setup" />
    </Page>
  );
}
