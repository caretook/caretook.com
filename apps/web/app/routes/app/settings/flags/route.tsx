import { settings } from "@caretook/data/i18n";
import { data } from "react-router";
import { SettingsPage } from "~/components/settings";
import { flagsTestable } from "~/lib/app-shell/flags";
import { useText } from "~/lib/i18n/useText";
import { settingsMeta } from "../settingsTitle";
import { FlagSwitches } from "./FlagSwitches";

// `/app/settings/flags`: each unfinished feature's switch for this device.
// Shared by web + native: no server part. Not found in production and the demo.

export const meta = () => settingsMeta("flags");

export function clientLoader() {
  if (!flagsTestable(import.meta.env.APP_ENV)) throw data("Not found", { status: 404 });
  return null;
}

export default function FlagsSettings() {
  const t = useText(settings);
  return (
    <SettingsPage id="flags" title={t("pages.flags.label")}>
      <FlagSwitches />
    </SettingsPage>
  );
}
