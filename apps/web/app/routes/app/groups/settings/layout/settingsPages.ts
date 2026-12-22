import type { GroupSettingsPage } from "~/lib/care-groups/urls";
import type { SettingsItem } from "~/lib/app-shell/settingsNav";
import type { LucideIcon } from "lucide-react";

import { groupSettings } from "@caretook/data/i18n";
import { Bot, CalendarDays, Info, Tag, Undo2, Users } from "lucide-react";
import { appUrls } from "~/lib/app-shell/appUrls";
import { onDemo } from "~/lib/marketing/noindex";

/** The list's rows: `GROUP_SETTINGS_PAGES` but a row's other tabs. */
type GroupSettingsRow = keyof typeof groupSettings.text.pages & GroupSettingsPage;

const page = (
  id: GroupSettingsRow,
  groupId: string,
  icon: LucideIcon,
  { path, covers = [] }: { path?: string; covers?: readonly GroupSettingsPage[] } = {},
) => ({
  id,
  ...groupSettings.text.pages[id],
  icon,
  path: path ?? appUrls.groupSettings(groupId, id),
  covers: covers.map((tab) => appUrls.groupSettings(groupId, tab)),
});

/**
 * A group's settings list, in order: the first row is what a wide screen
 * opens on `…/settings`. A row with tabs covers their addresses
 * (`detailsTabs`, `catalogTabs`). A new page is a card or a tab where it fits,
 * else one entry here, its words in `groupSettings`' `pages`; either way its
 * name goes in `GROUP_SETTINGS_PAGES` (`appUrls`) and its route in
 * `routes.ts`. The words here are the English: the layout shows the language's own.
 * The demo build has no AI assistants page: its server refuses connectors.
 */
export const groupSettingsPages = (groupId: string): (SettingsItem & { id: GroupSettingsRow })[] => [
  page("details", groupId, Info, { covers: ["sharing", "data"] }),
  page("members", groupId, Users),
  ...(onDemo() ? [] : [page("assistants", groupId, Bot)]),
  page("calendar", groupId, CalendarDays, { path: appUrls.calendarSettings(groupId) }),
  page("tags", groupId, Tag, { covers: ["symptoms", "roles"] }),
  page("recent", groupId, Undo2),
];
