import type { Route } from "./+types/route";

import { groupSettings } from "@caretook/data/i18n";
import { useMemo } from "react";
import { SettingsFrame } from "~/components/settings";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { groupSettingsPages } from "./settingsPages";

// `/app/groups/:groupId/settings`: the group's settings list beside (wide) or
// instead of (phones) the open subpage. Each subpage loads its own data; the
// group itself comes from the group route.

export default function GroupSettingsLayout({ params }: Route.ComponentProps) {
  const { groupId } = params;
  const t = useText(groupSettings);
  const items = useMemo(
    () =>
      groupSettingsPages(groupId).map((item) => ({
        ...item,
        label: t(`pages.${item.id}.label`),
        description: t(`pages.${item.id}.description`),
      })),
    [groupId, t],
  );
  return <SettingsFrame title={t("title")} listPath={appUrls.groupSettings(groupId)} items={items} />;
}
