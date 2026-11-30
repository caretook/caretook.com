import type { SettingsItem } from "~/lib/app-shell/settingsNav";
import type { AccountSettingsPage } from "~/lib/app-shell/urls";

import { CloudAlert, Languages, LayoutList, MonitorSmartphone, Phone, Ruler, UserRound } from "lucide-react";
import { appUrls } from "~/lib/app-shell/appUrls";

/**
 * The account's settings subpages, in list order: the first is what a wide
 * screen opens on `/app/settings`. A new subpage is one entry here (at the
 * end), its name in `ACCOUNT_SETTINGS_PAGES` (`appUrls`) and its route in
 * `routes.ts`.
 */
export const ACCOUNT_SETTINGS: readonly (SettingsItem & { id: AccountSettingsPage })[] = [
  {
    id: "units",
    label: "Units",
    description: "How temperature, weight, blood sugar and fluids show",
    icon: Ruler,
    path: appUrls.settings("units"),
  },
  {
    id: "language",
    label: "Language",
    description: "English or Español",
    icon: Languages,
    path: appUrls.settings("language"),
  },
  {
    id: "timeline",
    label: "Timeline layout",
    description: "Condensed or full",
    icon: LayoutList,
    path: appUrls.settings("timeline"),
  },
  {
    id: "account",
    label: "Account",
    description: "Your name and email, and signing out",
    icon: UserRound,
    path: appUrls.settings("account"),
  },
  {
    id: "contact",
    label: "Contact details",
    description: "Your phones, email and address, for your care groups",
    icon: Phone,
    path: appUrls.settings("contact"),
  },
  {
    id: "devices",
    label: "Devices",
    description: "Where you're signed in, and signing a device out",
    icon: MonitorSmartphone,
    path: appUrls.settings("devices"),
  },
  {
    id: "not-saved",
    label: "Changes not saved",
    description: "Changes from this device the server didn't save",
    icon: CloudAlert,
    path: appUrls.settings("not-saved"),
  },
];
