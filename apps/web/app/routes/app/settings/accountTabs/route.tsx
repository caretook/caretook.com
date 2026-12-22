import { settings } from "@caretook/data/i18n";
import { SettingsTabs } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { ACCOUNT_TABS } from "../settingsTitle";

// The settings list's Account row: its heading and tabs over the open one.
// Pathless: each tab is a page of its own (`account` is Profile).

export default function AccountTabs() {
  const t = useText(settings);
  return (
    <SettingsTabs
      title={t("pages.account.label")}
      label={t("accountTabs.label")}
      tabs={ACCOUNT_TABS.map((tab) => ({ label: t(`accountTabs.${tab}`), to: appUrls.settings(tab) }))}
    />
  );
}
