import { settings } from "@caretook/data/i18n";
import { appUrls } from "~/lib/app-shell/appUrls";
import { SettingsFrame } from "~/components/settings";
import { useText } from "~/lib/i18n/useText";
import { ACCOUNT_SETTINGS } from "./settingsPages";

// `/app/settings`: the account's settings list beside (wide) or instead of
// (phones) the open subpage. Each subpage loads its own data.

export default function SettingsLayout() {
  const t = useText(settings);
  const items = ACCOUNT_SETTINGS.map((item) => ({
    ...item,
    label: t(`pages.${item.id}.label`),
    description: t(`pages.${item.id}.description`),
  }));
  return <SettingsFrame title={t("title")} listPath={appUrls.settings()} items={items} />;
}
