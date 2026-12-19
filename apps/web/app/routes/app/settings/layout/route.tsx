import { settings } from "@caretook/data/i18n";
import { CircleQuestionMark } from "lucide-react";
import { appUrls } from "~/lib/app-shell/appUrls";
import { helpLink } from "~/lib/app-shell/helpLink";
import { SettingsFrame } from "~/components/settings";
import { useText } from "~/lib/i18n/useText";
import { ACCOUNT_SETTINGS } from "./settingsPages";

// `/app/settings`: the account's settings list beside (wide) or instead of
// (phones) the open subpage. Each subpage loads its own data.
// Help, after them, opens the help site.

export default function SettingsLayout() {
  const t = useText(settings);
  const items = ACCOUNT_SETTINGS.map((item) => ({
    ...item,
    label: t(`pages.${item.id}.label`),
    description: t(`pages.${item.id}.description`),
  }));
  const outside = [
    {
      id: "help",
      label: t("helpSite.label"),
      description: t("helpSite.description"),
      icon: CircleQuestionMark,
      link: helpLink(),
    },
  ];
  return <SettingsFrame title={t("title")} listPath={appUrls.settings()} items={items} outside={outside} />;
}
