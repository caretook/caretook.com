import { groupHome, HOME, searchString } from "../core/urls";

/**
 * A group's settings subpages (`…/settings/<page>`): the list's rows
 * (`settingsPages.ts`), each followed by the other tabs it covers.
 */
export const GROUP_SETTINGS_PAGES = [
  "details",
  "sharing",
  "data",
  "members",
  "assistants",
  "calendar",
  "tags",
  "symptoms",
  "roles",
  "recent",
] as const;
export type GroupSettingsPage = (typeof GROUP_SETTINGS_PAGES)[number];
const isGroupSettingsPage = (page: unknown): page is GroupSettingsPage =>
  (GROUP_SETTINGS_PAGES as readonly unknown[]).includes(page);

/** The Data tab's card of the files with the most words, which a link can land on. */
export const MOST_WORDS_ID = "most-words";

/** Members: `1` opens the Invite by email sheet. */
export const INVITE_PARAM = "invite";

const groupSettings = (groupId: string, page?: GroupSettingsPage) =>
  `${groupHome(groupId)}/settings${isGroupSettingsPage(page) ? `/${page}` : ""}`;

export const careGroupUrls = {
  /**
   * A group's settings: the list, or one of its subpages. An unknown subpage
   * is dropped (the list).
   */
  groupSettings,
  /** The Members page with its Invite by email sheet open (for someone who may invite). */
  inviteMember: (groupId: string) =>
    `${groupSettings(groupId, "members")}${searchString({ [INVITE_PARAM]: "1" })}`,
  /** The Data tab, at the files with the most words. */
  mostWords: (groupId: string) => `${groupSettings(groupId, "data")}#${MOST_WORDS_ID}`,
  /** Start another care group: who you care for, then its timeline. */
  newGroup: () => `${HOME}/groups/new`,
} as const;
