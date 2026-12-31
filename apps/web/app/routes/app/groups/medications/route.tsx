import type { Route } from "./+types/route";

import { useMemo } from "react";
import { medicationPages } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { Outlet, useLocation } from "react-router";
import { Menu, Page, PageHeader, TabNav, PrefetchPage } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { medicationTabOf } from "~/lib/medications/medicationSheets";
import { PrintMenu } from "./PrintMenu";
import { useAddMenu } from "./useAddMenu";

// Shared by web + native. The Medications page's frame: one header (the
// title, Print, and for writers the `+` menu: Medication, Pass) over three
// tabs, each its own route with its own loader and live queries: Schedule
// (`schedule/`, today's doses), the list (`list/`, search,
// filters and every medication) and Passes (`passes/`, the group's rounds).
// The add, edit and allergies sheets open over Schedule or the list (their
// children), the add-pass sheet over Passes. Plain `medications` opens
// Schedule (`index/`). On Schedule the `+` is outlined, whatever is due, so the
// next dose's button is the page's one solid one: the header takes it among its
// actions, since its own `add` is always solid.

export const meta = () => [{ title: pageTitle(textOf(medicationPages)("title")) }];

export default function Medications({ params }: Route.ComponentProps) {
  const group = useGroup();
  const t = useText(medicationPages);
  const section = sectionAccent("medications", { easy: group.easyRole });
  const { pathname, search } = useLocation();
  const tab = medicationTabOf(params.groupId, pathname);
  const add = useAddMenu(params.groupId, tab, search);
  const tabs = useMemo(
    () => [
      { label: t("tabs.schedule"), to: appUrls.medicationSchedule(params.groupId) },
      { label: t("tabs.list"), to: appUrls.medicationList(params.groupId) },
      { label: t("tabs.passes"), to: appUrls.medicationPasses(params.groupId) },
    ],
    [params.groupId, t],
  );

  return (
    <Page width="frame">
      <PageHeader
        title={t("title")}
        {...section}
        actions={
          <div className="flex items-center gap-2">
            <PrintMenu groupId={params.groupId} />
            {group.canWrite && (
              <Menu
                variant={tab === "schedule" ? "outlined" : "primary"}
                size="sm"
                shape="square"
                label={t("add")}
                title={t("add")}
                menuLabel={t("add")}
                items={add.items}
                data-add-medication=""
              >
                <Plus className="size-4" aria-hidden="true" />
              </Menu>
            )}
          </div>
        }
      />
      {/* The sheets' modules, loaded ahead, so they open offline too. */}
      {group.canWrite && add.prefetch.map((page) => <PrefetchPage key={page} page={page} />)}

      <TabNav label={t("tabs.label")} tabs={tabs} />

      {/* The tab, and any sheet over it. */}
      <Outlet />
    </Page>
  );
}
