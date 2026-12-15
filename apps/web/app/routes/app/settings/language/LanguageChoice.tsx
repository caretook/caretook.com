import type { MySettings } from "~/lib/app-shell/me";
import type { chooseLanguage } from "~/lib/i18n/chooseLanguage";

import { common } from "@caretook/data/i18n";
import { LanguagePicker } from "~/components/i18n/LanguagePicker";
import { SaveStatusLine, SettingsCard, SettingsPage } from "~/components/settings";
import { useMySettings } from "~/lib/app-shell/me";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useLanguageChoice } from "./useLanguageChoice";

const HEADING = "language-heading";

/** The page. Until a language is chosen, the one on screen is marked. */
export function LanguageChoice({
  userId,
  settings,
  pickLanguage,
}: {
  userId: string;
  settings: MySettings;
  /** Shows a chosen language (tests pass their own). */
  pickLanguage?: typeof chooseLanguage;
}) {
  const t = useText(common);
  const { language } = useMySettings(userId, settings);
  const { value, status, choose } = useLanguageChoice(userId, language, useLanguage(), pickLanguage);
  return (
    <SettingsPage title={t("language.label")} headingId={HEADING}>
      <SettingsCard>
        <LanguagePicker labelledBy={HEADING} value={value} onChange={choose} />
        <SaveStatusLine status={status} />
      </SettingsCard>
    </SettingsPage>
  );
}
