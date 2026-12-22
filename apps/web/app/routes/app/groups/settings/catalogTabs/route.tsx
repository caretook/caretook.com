import { entryWords, groupSettings, tags } from "@caretook/data/i18n";
import { SettingsTabs } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";

// The settings list's "Tags, symptoms & roles" row: its heading and tabs over
// the open one, each named by its page's own title. Pathless: each tab is a
// page of its own.

export default function CatalogTabs() {
  const t = useText(groupSettings);
  const tagWords = useText(tags);
  const entry = useText(entryWords);
  const { id } = useGroup();
  return (
    <SettingsTabs
      title={t("pages.tags.label")}
      label={t("catalogTabs")}
      tabs={[
        { label: tagWords("settings.title"), to: appUrls.groupSettings(id, "tags") },
        { label: entry("symptoms.title"), to: appUrls.groupSettings(id, "symptoms") },
        { label: t("roles.title"), to: appUrls.groupSettings(id, "roles") },
      ]}
    />
  );
}
