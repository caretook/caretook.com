import type { Route } from "./+types/route";

import { common } from "@caretook/data/i18n";
import { LanguagePicker } from "~/components/i18n/LanguagePicker";
import { SaveStatusLine, SettingsCard, SettingsPage, useSavedChoice } from "~/components/settings";
import { loadSettings, saveSettings, useMySettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useLanguage, useText } from "~/lib/i18n/useText";

// `/app/settings/language`. Shared by web + native: client-only data.

export const meta = () => [{ title: `${textOf(common)("language.label")} · Settings · Caretook` }];

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { userId: user.id, ...(await loadSettings(request, user.id)) };
}

const HEADING = "language-heading";

/**
 * The account's language, saved as soon as it's chosen. Until one is chosen, the one on screen is marked. The
 * save is all this page does: the /app layout shows what's saved and keeps it on the device (`useSavedLanguage`).
 */
export default function LanguageSettings({ loaderData }: Route.ComponentProps) {
  const { userId } = loaderData;
  const t = useText(common);
  const onScreen = useLanguage();
  const { language = onScreen } = useMySettings(userId, loaderData);
  const { value, status, choose } = useSavedChoice(language, (next) =>
    saveSettings(userId, { language: next }),
  );
  return (
    <SettingsPage title={t("language.label")} headingId={HEADING}>
      <SettingsCard>
        <LanguagePicker labelledBy={HEADING} value={value} onChange={choose} />
        <SaveStatusLine status={status} />
      </SettingsCard>
    </SettingsPage>
  );
}
