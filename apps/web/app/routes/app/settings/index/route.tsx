import { redirect } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { isWideSettings } from "~/components/settings";
import { ACCOUNT_SETTINGS } from "../layout/settingsPages";
import { settingsMeta } from "../settingsTitle";

// `/app/settings` itself: the list on phones (the layout renders it). Wide
// screens show the side nav beside a subpage instead, so they open the first.

export const meta = () => settingsMeta();

const FIRST = ACCOUNT_SETTINGS[0]?.path ?? appUrls.settings("account");

export function clientLoader() {
  if (isWideSettings()) throw redirect(FIRST);
  return null;
}

// The layout renders the list (and follows a window that widens later).
export default function SettingsIndex() {
  return null;
}
