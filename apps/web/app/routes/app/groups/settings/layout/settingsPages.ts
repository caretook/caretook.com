import type { GroupSettingsPage } from "~/lib/care-groups/urls";
import type { SettingsItem } from "~/lib/app-shell/settingsNav";
import type { LucideIcon } from "lucide-react";

import { groupSettings } from "@caretook/data/i18n";
import { Bandage, Bot, CalendarDays, Info, Tag, Undo2, UserCog, Users } from "lucide-react";
import { appUrls } from "~/lib/app-shell/appUrls";
import { onDemo } from "~/lib/marketing/noindex";

const page = (
  id: GroupSettingsPage,
  groupId: string,
  icon: LucideIcon,
  path = appUrls.groupSettings(groupId, id),
) => ({
  id,
  ...groupSettings.text.pages[id],
  icon,
  path,
});

/**
 * A group's settings subpages, in list order: the first is what a wide
 * screen opens on `…/settings`. A new subpage is one entry here (its words
 * in `groupSettings`' `pages`), its name in `GROUP_SETTINGS_PAGES`
 * (`appUrls`) and its route in `routes.ts`, each at the same place in its
 * list. The words here are the English: the layout shows the language's own.
 * The demo build has no AI assistants page: its server refuses connectors.
 */
export const groupSettingsPages = (groupId: string): (SettingsItem & { id: GroupSettingsPage })[] => [
  page("details", groupId, Info),
  page("members", groupId, Users),
  ...(onDemo() ? [] : [page("assistants", groupId, Bot)]),
  page("calendar", groupId, CalendarDays, appUrls.calendarSettings(groupId)),
  page("tags", groupId, Tag),
  page("symptoms", groupId, Bandage),
  page("roles", groupId, UserCog),
  page("recent", groupId, Undo2),
];
