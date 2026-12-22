import type { AccountSettingsPage } from "~/lib/app-shell/urls";

import { settings } from "@caretook/data/i18n";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";

/** The Account row's tabs, in order: the row's own page, then those it covers. */
export const ACCOUNT_TABS = ["account", "contact", "sign-in", "data"] as const;
type AccountTab = (typeof ACCOUNT_TABS)[number];
const isAccountTab = (page: AccountSettingsPage): page is AccountTab =>
  ACCOUNT_TABS.some((tab) => tab === page);

/**
 * A settings page's `meta`: "Display · Settings · Caretook", a tab's
 * "Sign-in · Account · Caretook", or the list's own without a page.
 */
export const settingsMeta = (page?: AccountSettingsPage) => {
  const t = textOf(settings);
  if (page && isAccountTab(page))
    return [{ title: pageTitle(t(`accountTabs.${page}`), t("pages.account.label")) }];
  return [{ title: pageTitle(page && t(`pages.${page}.label`), t("title")) }];
};
