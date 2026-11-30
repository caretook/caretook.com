import type { Route } from "./+types/route";

import { loadSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { settingsMeta } from "../settingsTitle";
import { LanguageChoice } from "./LanguageChoice";

// `/app/settings/language`. Shared by web + native: client-only data.

export const meta = () => settingsMeta("language");

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { userId: user.id, ...(await loadSettings(request, user.id)) };
}

export default function LanguageSettings({ loaderData }: Route.ComponentProps) {
  const { userId, ...settings } = loaderData;
  return <LanguageChoice userId={userId} settings={settings} />;
}
