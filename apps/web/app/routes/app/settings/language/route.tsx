import type { Route } from "./+types/route";

import { common } from "@caretook/data/i18n";
import { LanguagePicker } from "~/components/i18n/LanguagePicker";
import { SaveStatusLine, SettingsCard, SettingsPage, useSavedChoice } from "~/components/settings";
import { loadSettings, saveSettings, useMySettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { textOf } from "~/lib/i18n/text";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { applyLanguage } from "~/lib/i18n/language";

// `/app/settings/language`. Shared by web + native: client-only data.

export const meta = () => [{ title: `${textOf(common)("language.label")} · Settings · Caretook` }];

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  return { userId: user.id, ...(await loadSettings(request, user.id)) };
}

const HEADING = "language-heading";

/**
 * The account's language, saved as soon as it's chosen. Until one is chosen, the one on screen is marked. The
 * page shows it first, then saves it; the /app layout keeps what's saved on the device (`useSavedLanguage`).
 */
export default function LanguageSettings({ loaderData }: Route.ComponentProps) {
  const { userId } = loaderData;
  const t = useText(common);
  const onScreen = useLanguage();
  const { language = onScreen } = useMySettings(userId, loaderData);
  const { value, status, choose } = useSavedChoice(language, async (next) => {
    // Its text first: a language the page can't show isn't saved.
    if (!(await applyLanguage(next))) throw new Error("The language's text couldn't be loaded");
    try {
      return await saveSettings(userId, { language: next });
    } catch (e) {
      void applyLanguage(language);
      throw e;
    }
  });
  return (
    <SettingsPage title={t("language.label")} headingId={HEADING}>
      <SettingsCard>
        <LanguagePicker labelledBy={HEADING} value={value} onChange={choose} />
        <SaveStatusLine status={status} />
      </SettingsCard>
    </SettingsPage>
  );
}
