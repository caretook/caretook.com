import type { AccountSettingsPage } from "~/lib/app-shell/urls";

import { settings } from "@caretook/data/i18n";
import { pageTitle } from "~/lib/app-shell/pageTitle";
import { textOf } from "~/lib/i18n/text";

/** A settings page's `meta`: "Units · Settings · Caretook", or the list's own without a page. */
export const settingsMeta = (page?: AccountSettingsPage) => {
  const t = textOf(settings);
  return [{ title: pageTitle(page && t(`pages.${page}.label`), t("title")) }];
};
