import type { TabNavTab } from "~/components/ui";

import { Outlet } from "react-router";
import { TabNav, TITLE_PAGE } from "~/components/ui";

/**
 * Settings pages that share one row of the list: their heading, their tabs
 * and the open one (the `Outlet`, a `tabbed` `SettingsPage`). Drawn by the
 * pages' shared layout route, so the heading and the tabs' underline stay
 * while the tab changes. `label` names the tabs (unique on the screen).
 */
export function SettingsTabs({
  title,
  label,
  tabs,
}: {
  title: string;
  label: string;
  tabs: readonly TabNavTab[];
}) {
  return (
    <div className="space-y-4">
      <h1 data-page-title="" className={TITLE_PAGE}>
        {title}
      </h1>
      <TabNav label={label} tabs={tabs} />
      <Outlet />
    </div>
  );
}
