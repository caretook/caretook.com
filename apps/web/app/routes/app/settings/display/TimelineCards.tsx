import type { EasyModeSetting, TimelineView } from "@caretook/data/schema";
import type { MySettings } from "~/lib/app-shell/me";

import { settings as settingsText } from "@caretook/data/i18n";
import { SaveStatusLine, SettingsCard, useSavedChoice } from "~/components/settings";
import { ChoiceGroup } from "~/components/ui";
import { saveSettings, useMySettings } from "~/lib/app-shell/me";
import { clearToggles } from "~/lib/assistant/easyModeToggle";
import { useText } from "~/lib/i18n/useText";

const TIMELINE_VIEWS: TimelineView[] = ["rows", "cards"];

type CardProps = { userId: string; settings: MySettings };

/** Condensed or full: the preference the timeline's own toggle changes, saved the same way. */
export function TimelineLayoutCard({ userId, settings }: CardProps) {
  const t = useText(settingsText);
  const { timelineView } = useMySettings(userId, settings);
  const layout = useSavedChoice(timelineView, (next) => saveSettings(userId, { timelineView: next }));
  return (
    <SettingsCard id="layout" title={t("timeline.title")}>
      <p className="text-muted text-sm">{t("timeline.help")}</p>
      <ChoiceGroup
        name="timelineView"
        // `SettingsCard` names its heading `<id>-heading`.
        labelledBy="layout-heading"
        options={TIMELINE_VIEWS.map((view) => ({ value: view, label: t(`layout.${view}`) }))}
        value={layout.value}
        onChange={layout.choose}
      />
      <SaveStatusLine status={layout.status} />
    </SettingsCard>
  );
}

/**
 * Easy mode: always or never (an Easy helper or Easy viewer has it in their
 * group whatever this says); choosing clears this device's easy/full toggles,
 * so the choice shows at once.
 */
export function EasyModeCard({ userId, settings }: CardProps) {
  const t = useText(settingsText);
  const { easyMode } = useMySettings(userId, settings);
  // A device's copy from before the easy roles may still say `group` ("follow the group"): that reads as Never.
  const easy = useSavedChoice<EasyModeSetting>(easyMode === "easy" ? "easy" : "full", (next) => {
    clearToggles(userId);
    return saveSettings(userId, { easyMode: next });
  });
  return (
    <SettingsCard id="easy-mode" title={t("timeline.easyMode")}>
      <p className="text-muted text-sm">{t("timeline.easyHelp")}</p>
      <ChoiceGroup
        name="easyMode"
        labelledBy="easy-mode-heading"
        options={[
          { value: "easy", label: t("timeline.easyAlways") },
          { value: "full", label: t("timeline.easyNever") },
        ]}
        value={easy.value}
        onChange={easy.choose}
      />
      <SaveStatusLine status={easy.status} />
    </SettingsCard>
  );
}
