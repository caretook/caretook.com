import type { Measure } from "@caretook/data/schema";
import type { MySettings } from "~/lib/app-shell/me";

import { settings as settingsText } from "@caretook/data/i18n";
import { UNIT_LABEL, UNIT_OPTIONS } from "@caretook/data/schema";
import { SaveStatusLine, SettingsCard, useSavedChoice } from "~/components/settings";
import { ChoiceGroup } from "~/components/ui";
import { cachedSettings, saveSettings, useMySettings } from "~/lib/app-shell/me";
import { useText } from "~/lib/i18n/useText";

const MEASURES: Measure[] = ["temperature", "weight", "glucose", "volume", "energy"];

/**
 * The unit each measure shows in, saved as soon as it's chosen. A tap changes
 * one measure of the units kept at that moment, so quick taps on two keep both.
 */
export function UnitsCard({ userId, settings }: { userId: string; settings: MySettings }) {
  const t = useText(settingsText);
  const { units } = useMySettings(userId, settings);
  const { status, choose } = useSavedChoice(units, (next) => saveSettings(userId, { units: next }));
  return (
    <SettingsCard id="units" title={t("units.title")}>
      <p className="text-muted text-sm">{t("units.help")}</p>
      {MEASURES.map((measure) => (
        <ChoiceGroup<string>
          key={measure}
          name={measure}
          label={t(`units.measure.${measure}`)}
          options={UNIT_OPTIONS[measure].map((unit) => ({ value: unit, label: UNIT_LABEL[unit] }))}
          value={units[measure]}
          onChange={(unit) => choose({ ...cachedSettings(userId).units, [measure]: unit })}
        />
      ))}
      <SaveStatusLine status={status} />
    </SettingsCard>
  );
}
