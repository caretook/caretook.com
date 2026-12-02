import type { GroupSettingsPage } from "~/lib/care-groups/urls";
import type { SettingsItem } from "~/lib/app-shell/settingsNav";

import { Bandage, Bot, CalendarDays, Info, Tag, Undo2, UserCog, Users } from "lucide-react";
import { appUrls } from "~/lib/app-shell/appUrls";

/**
 * A group's settings subpages, in list order: the first is what a wide
 * screen opens on `…/settings`. A new subpage is one entry here, its name
 * in `GROUP_SETTINGS_PAGES` (`appUrls`) and its route in `routes.ts`, each
 * at the same place in its list.
 */
export const groupSettingsPages = (groupId: string): (SettingsItem & { id: GroupSettingsPage })[] => [
  {
    id: "details",
    label: "Details",
    description: "The care group's name and the recipient's time zone",
    icon: Info,
    path: appUrls.groupSettings(groupId, "details"),
  },
  {
    id: "members",
    label: "Members",
    description: "Who's in the care group, and their roles",
    icon: Users,
    path: appUrls.groupSettings(groupId, "members"),
  },
  {
    id: "assistants",
    label: "Assistants",
    description: "Whether members may connect their own AI assistant",
    icon: Bot,
    path: appUrls.groupSettings(groupId, "assistants"),
  },
  {
    id: "calendar",
    label: "Calendar & reminders",
    description: "Your reminder emails, calendar feed and what they say",
    icon: CalendarDays,
    path: appUrls.calendarSettings(groupId),
  },
  {
    id: "tags",
    label: "Tags",
    description: "The group's tags: their names, colors and how many items carry each",
    icon: Tag,
    path: appUrls.groupSettings(groupId, "tags"),
  },
  {
    id: "symptoms",
    label: "Symptoms",
    description:
      "The symptoms the group logs: how many entries each has, and archiving ones no longer needed",
    icon: Bandage,
    path: appUrls.groupSettings(groupId, "symptoms"),
  },
  {
    id: "roles",
    label: "Roles",
    description: "What people can do on an event: the built-in roles and the group's own",
    icon: UserCog,
    path: appUrls.groupSettings(groupId, "roles"),
  },
  {
    id: "recent",
    label: "Recent actions",
    description: "What you did on this device in the last half hour, with Undo",
    icon: Undo2,
    path: appUrls.groupSettings(groupId, "recent"),
  },
];
