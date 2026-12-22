import { groupSettings } from "@caretook/data/i18n";
import { SettingsTabs } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { groupSettingsAccess } from "../groupSettings";

// The settings list's Details row: its heading and tabs over the open one.
// Pathless: each tab is a page of its own (`details` is Group). Sharing holds
// only what owners and admins change, so only they see it.

export default function DetailsTabs() {
  const t = useText(groupSettings);
  const { id, role } = useGroup();
  const sharing = groupSettingsAccess(id, role).renameGroup;
  return (
    <SettingsTabs
      title={t("pages.details.label")}
      label={t("detailsTabs.label")}
      tabs={[
        { label: t("detailsTabs.details"), to: appUrls.groupSettings(id, "details") },
        ...(sharing ? [{ label: t("detailsTabs.sharing"), to: appUrls.groupSettings(id, "sharing") }] : []),
        { label: t("detailsTabs.data"), to: appUrls.groupSettings(id, "data") },
      ]}
    />
  );
}
