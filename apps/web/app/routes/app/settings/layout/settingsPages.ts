import type { SettingsItem } from "~/lib/app-shell/settingsNav";
import type { LucideIcon } from "lucide-react";
import type { AccountSettingsPage } from "~/lib/app-shell/urls";

import { settings } from "@caretook/data/i18n";
import { CloudAlert, Flag, MonitorSmartphone, SlidersHorizontal, UserRound } from "lucide-react";
import { appUrls } from "~/lib/app-shell/appUrls";
import { flagsTestable } from "~/lib/app-shell/flags";
import { BUILD_APP_ENV } from "~/lib/marketing/noindex";
import { ACCOUNT_TABS } from "../settingsTitle";

/** The list's rows: `ACCOUNT_SETTINGS_PAGES` but Account's other tabs. */
type AccountSettingsRow = keyof typeof settings.text.pages & AccountSettingsPage;

const page = (
  id: AccountSettingsRow,
  icon: LucideIcon,
  covers: readonly AccountSettingsPage[] = [],
): SettingsItem & { id: AccountSettingsRow } => ({
  id,
  ...settings.text.pages[id],
  icon,
  path: appUrls.settings(id),
  covers: covers.map((tab) => appUrls.settings(tab)),
});

/**
 * The account's settings list, in order: the first row is what a wide screen
 * opens on `/app/settings`. A row with tabs covers their addresses
 * (`accountTabs`). A new page is a card or a tab where it fits, else one entry
 * here, its words in `settings`' `pages`; either way its name goes in
 * `ACCOUNT_SETTINGS_PAGES` (`appUrls`) and its route in `routes.ts`. The words
 * here are the English: the layout shows the language's own.
 */
export const accountSettings = (
  appEnv: string | undefined,
): (SettingsItem & { id: AccountSettingsRow })[] => [
  page("account", UserRound, ACCOUNT_TABS.slice(1)),
  page("display", SlidersHorizontal),
  page("devices", MonitorSmartphone),
  page("not-saved", CloudAlert),
  // The Flags page is for testers: not listed in production or the demo.
  ...(flagsTestable(appEnv) ? [page("flags", Flag)] : []),
];

export const ACCOUNT_SETTINGS: readonly (SettingsItem & { id: AccountSettingsRow })[] =
  accountSettings(BUILD_APP_ENV);
