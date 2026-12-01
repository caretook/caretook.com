import type { EasyModeSetting, TimelineView } from "@caretook/data/schema";
import type { Route } from "./+types/route";

import { settings } from "@caretook/data/i18n";
import { SaveStatusLine, SettingsCard, SettingsPage, useSavedChoice } from "~/components/settings";
import { ChoiceGroup } from "~/components/ui";
import { loadSettings, saveSettings, useMySettings } from "~/lib/app-shell/me";
import { clearToggles } from "~/lib/assistant/easyModeToggle";
import { sessionContext } from "~/lib/auth/session";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";

// `/app/settings/timeline`. Shared by web + native: client-only data.

export const meta = () => settingsMeta("timeline");

export async function clientLoader({ request, context }: Route.ClientLoaderArgs) {
  const { user } = context.get(sessionContext);
  // The device-side read the timeline uses: it sends a layout change that's
  // still pending first, so this page never shows an older choice.
  return { userId: user.id, ...(await loadSettings(request, user.id)) };
}

const TIMELINE_VIEWS: TimelineView[] = ["rows", "cards"];

const LAYOUT_HEADING = "layout-heading";
// `SettingsCard` names its heading `<id>-heading`.
const EASY_HEADING = "easy-mode-heading";

/**
 * Condensed or full: the preference the timeline's own toggle changes, saved the
 * same way (`saveSettings`), as soon as it's chosen. Offline, it's kept on
 * this device and sent on the next online visit. Then easy mode: always or
 * never (an Easy helper or Easy viewer has it in their group whatever this
 * says); choosing clears this device's easy/full toggles, so the choice shows
 * at once.
 */
export default function TimelineLayoutSettings({ loaderData }: Route.ComponentProps) {
  const t = useText(settings);
  const { userId } = loaderData;
  const mine = useMySettings(userId, loaderData);
  const layout = useSavedChoice(mine.timelineView, (timelineView) => saveSettings(userId, { timelineView }));
  // A device's copy from before the easy roles may still say `group` ("follow the group"): that reads as Never.
  const easy = useSavedChoice<EasyModeSetting>(mine.easyMode === "easy" ? "easy" : "full", (easyMode) => {
    clearToggles(userId);
    return saveSettings(userId, { easyMode });
  });

  return (
    <SettingsPage title={t("pages.timeline.label")} headingId={LAYOUT_HEADING}>
      <SettingsCard>
        <p className="text-muted text-sm">{t("timeline.help")}</p>
        <ChoiceGroup
          name="timelineView"
          labelledBy={LAYOUT_HEADING}
          options={TIMELINE_VIEWS.map((view) => ({ value: view, label: t(`layout.${view}`) }))}
          value={layout.value}
          onChange={layout.choose}
        />
        <SaveStatusLine status={layout.status} />
      </SettingsCard>
      <SettingsCard id="easy-mode" title={t("timeline.easyMode")}>
        <p className="text-muted text-sm">{t("timeline.easyHelp")}</p>
        <ChoiceGroup
          name="easyMode"
          labelledBy={EASY_HEADING}
          options={[
            { value: "easy", label: t("timeline.easyAlways") },
            { value: "full", label: t("timeline.easyNever") },
          ]}
          value={easy.value}
          onChange={easy.choose}
        />
        <SaveStatusLine status={easy.status} />
      </SettingsCard>
    </SettingsPage>
  );
}
