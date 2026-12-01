import type { SettingsItem } from "~/lib/app-shell/settingsNav";
import type { LucideIcon } from "lucide-react";
import type { AccountSettingsPage } from "~/lib/app-shell/urls";

import { settings } from "@caretook/data/i18n";
import { CloudAlert, Languages, LayoutList, MonitorSmartphone, Phone, Ruler, UserRound } from "lucide-react";
import { appUrls } from "~/lib/app-shell/appUrls";

const page = (id: AccountSettingsPage, icon: LucideIcon): SettingsItem & { id: AccountSettingsPage } => ({
  id,
  ...settings.text.pages[id],
  icon,
  path: appUrls.settings(id),
});

/**
 * The account's settings subpages, in list order: the first is what a wide
 * screen opens on `/app/settings`. A new subpage is one entry here (at the
 * end), its words in `settings`' `pages`, its name in `ACCOUNT_SETTINGS_PAGES`
 * (`appUrls`) and its route in `routes.ts`. The words here are the English:
 * the layout shows the language's own.
 */
export const ACCOUNT_SETTINGS: readonly (SettingsItem & { id: AccountSettingsPage })[] = [
  page("units", Ruler),
  page("language", Languages),
  page("timeline", LayoutList),
  page("account", UserRound),
  page("contact", Phone),
  page("devices", MonitorSmartphone),
  page("not-saved", CloudAlert),
];
