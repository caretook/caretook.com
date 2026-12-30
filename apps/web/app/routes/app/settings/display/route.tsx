import type { Route } from "./+types/route";

import { settings } from "@caretook/data/i18n";
import { SettingsPage } from "~/components/settings";
import { loadSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { LanguageChoice } from "../language/LanguageChoice";
import { settingsMeta } from "../settingsTitle";
import { ScanLightCard } from "./ScanLightCard";
import { EasyModeCard, TimelineLayoutCard } from "./TimelineCards";
import { UnitsCard } from "./UnitsCard";

// `/app/settings/display`: how the app looks for you, each choice saved as
// it's made (`saveSettings`: offline, it's kept on this device and sent on the
// next online visit). Shared by web + native: client-only data.

export const meta = () => settingsMeta("display");

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  // The device-side read the timeline uses: it sends a change that's still
  // pending first, so this page never shows an older choice.
  return { userId: user.id, settings: await loadSettings(request, user.id) };
}

export default function DisplaySettings({ loaderData }: Route.ComponentProps) {
  const t = useText(settings);
  return (
    <SettingsPage title={t("pages.display.label")}>
      <LanguageChoice {...loaderData} />
      <UnitsCard {...loaderData} />
      <TimelineLayoutCard {...loaderData} />
      <EasyModeCard {...loaderData} />
      <ScanLightCard />
    </SettingsPage>
  );
}
