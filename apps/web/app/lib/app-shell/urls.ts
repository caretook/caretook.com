import type { GroupSetupStep } from "./groupSetupSteps";

import { groupHome, HOME, searchString } from "../core/urls";
import { GROUP_SETUP_STEPS, isGroupSetupStep, SETUP_STEP_SEGMENTS } from "./groupSetupSteps";

/** `/app?groups=1`: show the list of groups rather than going on to one. */
export const GROUP_LIST_PARAM = "groups";

/**
 * The account's settings subpages (`/app/settings/<page>`): the list's rows
 * (`settingsPages.ts`), each followed by the other tabs it covers.
 */
export const ACCOUNT_SETTINGS_PAGES = [
  "account",
  "contact",
  "sign-in",
  "data",
  "display",
  "devices",
  "not-saved",
  "flags",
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
    `${groupHome(groupId)}/setup/${SETUP_STEP_SEGMENTS[isGroupSetupStep(step) ? step : GROUP_SETUP_STEPS[0]]}`,
  /** Before the steps, on the web: the app, offered. Not a step. */
  setupApp: (groupId: string) => `${groupHome(groupId)}/setup/app`,
  /** After the steps, on the web: the app, offered again. Not a step. */
  setupAppReady: (groupId: string) => `${groupHome(groupId)}/setup/app-ready`,
} as const;
