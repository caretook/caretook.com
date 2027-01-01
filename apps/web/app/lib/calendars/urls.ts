import { careGroupUrls } from "../care-groups/urls";
import { groupHome } from "../core/urls";

export const calendarUrls = {
  /** A group's "Calendar & reminders" page (a group settings subpage): reminders, the feed, Google and details. */
  calendarSettings: (groupId: string) => careGroupUrls.groupSettings(groupId, "calendar"),
  /** The easy roles' own page for their reminders, as group settings are closed to them. */
  reminders: (groupId: string) => `${groupHome(groupId)}/reminders`,
} as const;
