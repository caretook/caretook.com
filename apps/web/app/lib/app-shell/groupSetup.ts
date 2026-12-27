import type { GroupSetupStep } from "./groupSetupSteps";
import type { GroupSetup } from "@caretook/data/schema";

import { isOwnerRole } from "@caretook/data/permissions";
import { GROUP_SETUP_STEPS } from "./groupSetupSteps";
import { STANDALONE_QUERY } from "./installWatch";
import { inSetupWindow } from "./setupWindow";

export {
  GROUP_SETUP_STEPS,
  isGroupSetupStep,
  nextSetupStep,
  setupStepAt,
  type GroupSetupStep,
} from "./groupSetupSteps";

// The setup rules for a care group: who sets it up, which of
// the setup pages' steps are done, whether the flow is finished, and whether
// opening the group should go to its setup pages. Pure: every step's state
// comes from the group's synced data on the device (`gettingStarted.sync.ts`
// reads it); only the account's choices are stored (`preferences.groupSetup`
// and the old `setupDismissed`).

/** What the device knows about the group that the setup rules need. */
export type GroupSetupFacts = Readonly<{
  /** A live provider. */
  hasProvider: boolean;
  /** A live medication. */
  hasMedication: boolean;
  /**
   * The group's earliest member (by when they joined), whoever they are now.
   * `care_group.created_by` isn't used: `/join` groups record the system
   * user and staff groups the staff member.
   */
  earliestMemberId: string | null;
}>;

const DONE: Record<GroupSetupStep, (facts: GroupSetupFacts) => boolean> = {
  providers: (f) => f.hasProvider,
  medications: (f) => f.hasMedication,
};

/** Whether a step holds anything yet. */
export const setupStepDone = (step: GroupSetupStep, facts: GroupSetupFacts) => DONE[step](facts);

/**
 * Whether this person sets the group up: its earliest member, while an
 * owner. That is the creator, the `/join` sign-up and the owner a staff
 * member invited; everyone else opens on the timeline, never the setup pages.
 */
export const setsUpGroup = ({
  userId,
  role,
  facts,
}: {
  userId: string;
  role: string | null | undefined;
  facts: Pick<GroupSetupFacts, "earliestMemberId">;
}) => isOwnerRole(role) && facts.earliestMemberId === userId;

/** Each step with whether it's done, in flow order. */
export const groupSetupSteps = (facts: GroupSetupFacts) =>
  GROUP_SETUP_STEPS.map((id) => ({ id, done: DONE[id](facts) }));

/** Whether every step is done. */
export const groupSetupFinished = (facts: GroupSetupFacts) =>
  GROUP_SETUP_STEPS.every((id) => DONE[id](facts));

/** The first step not done yet, or null when the flow is finished. */
export const firstUnfinishedStep = (facts: GroupSetupFacts): GroupSetupStep | null =>
  GROUP_SETUP_STEPS.find((id) => !DONE[id](facts)) ?? null;

/** Whether the account has opened this group's setup pages (on any device). */
export const setupOpened = (groupSetup: GroupSetup | undefined, groupId: string) =>
  groupSetup?.[groupId]?.opened === true;

/**
 * Whether this is the installed app, which has a first open of its own: the native build, or the website opened
 * from the home screen (`navigator.standalone` is Safari's own word for it). Both share the one record.
 */
export const inInstalledApp = () =>
  import.meta.env.BUILD_TARGET === "native" ||
  window.matchMedia(STANDALONE_QUERY).matches ||
  (navigator as { standalone?: boolean }).standalone === true;

/**
 * Whether the setup pages have had their first open here: any open, for the
 * website; one in the installed app, for the app (`inApp`), so setup begun on
 * the web goes on in the app (B-3985).
 */
export const setupOpenedHere = (groupSetup: GroupSetup | undefined, groupId: string, inApp: boolean) =>
  inApp ? groupSetup?.[groupId]?.openedInApp === true : setupOpened(groupSetup, groupId);

/**
 * Where opening the group should go first, or null to open it as asked: the
 * first unfinished step, only when the settings are known (a new or wiped
 * device never redirects again), this person sets the group up, the flow
 * isn't finished, and the account has neither opened it nor dismissed the
 * old setup card for this group. The installed app (`inApp`) asks once more
 * for a group opened only on the web, within the setup window: someone with
 * an old group who installs the app isn't sent to its setup.
 */
export const setupRedirectStep = ({
  groupId,
  userId,
  role,
  facts,
  settingsKnown,
  settings,
  inApp,
  joinedAt,
  now,
}: {
  groupId: string;
  userId: string;
  role: string | null | undefined;
  facts: GroupSetupFacts;
  settingsKnown: boolean;
  settings: Readonly<{ groupSetup: GroupSetup; setupDismissed: readonly string[] }>;
  /** `inInstalledApp()`. */
  inApp: boolean;
  /** When this person joined the group. */
  joinedAt: string | null | undefined;
  now: number;
}): GroupSetupStep | null => {
  if (!settingsKnown || !setsUpGroup({ userId, role, facts })) return null;
  if (setupOpenedHere(settings.groupSetup, groupId, inApp) || settings.setupDismissed.includes(groupId))
    return null;
  if (setupOpened(settings.groupSetup, groupId) && !inSetupWindow(joinedAt, now)) return null;
  return firstUnfinishedStep(facts);
};
