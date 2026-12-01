import type { GroupSetupStep } from "./groupSetupSteps";

import { groupHome, HOME, searchString } from "../core/urls";
import { GROUP_SETUP_STEPS, isGroupSetupStep } from "./groupSetupSteps";

/** `/app?groups=1`: show the list of groups rather than going on to one. */
export const GROUP_LIST_PARAM = "groups";

/** The account's settings subpages, in list order (`/app/settings/<page>`). */
export const ACCOUNT_SETTINGS_PAGES = [
  "units",
  "language",
  "timeline",
  "account",
  "contact",
  "devices",
  "not-saved",
] as const;
export type AccountSettingsPage = (typeof ACCOUNT_SETTINGS_PAGES)[number];
const isAccountSettingsPage = (page: unknown): page is AccountSettingsPage =>
  (ACCOUNT_SETTINGS_PAGES as readonly unknown[]).includes(page);

export const appShellUrls = {
  /** `/app`: the last group's timeline, the only group's, or the list of groups. */
  home: () => HOME,
  /**
   * The account's settings: the list, or one of its subpages. An unknown
   * subpage is dropped (the list).
   */
  settings: (page?: AccountSettingsPage) =>
    `${HOME}/settings${isAccountSettingsPage(page) ? `/${page}` : ""}`,
  /** `/app`'s list of groups, even when it would go on to one (easy mode's way to another group). */
  groupList: () => `${HOME}${searchString({ [GROUP_LIST_PARAM]: "1" })}`,
  /** A group's setup pages: one step, by default (or for an unknown one) the first. */
  setup: (groupId: string, step?: GroupSetupStep) =>
    `${groupHome(groupId)}/setup/${isGroupSetupStep(step) ? step : GROUP_SETUP_STEPS[0]}`,
  /** The setup pages' last page, after the steps: Jot to try. Not a step. */
  setupJot: (groupId: string) => `${groupHome(groupId)}/setup/jot`,
  /** After Jot, on a device that can install the app: how to. Not a step. */
  setupInstall: (groupId: string) => `${groupHome(groupId)}/setup/install`,
  /** An invited member's welcome. */
  welcome: (groupId: string) => `${groupHome(groupId)}/welcome`,
  /** After the welcome, for a role that logs: Jot to try. */
  welcomeJot: (groupId: string) => `${groupHome(groupId)}/welcome/jot`,
  /** The welcome's last page, on a device that can install the app: how to. */
  welcomeInstall: (groupId: string) => `${groupHome(groupId)}/welcome/install`,
} as const;
