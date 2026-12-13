import type { GroupSetup } from "@caretook/data/schema";
import type { Words } from "@caretook/data/i18n";

import { shellPages } from "@caretook/data/i18n";
import { isGroupRoleName } from "@caretook/data/permissions";
import { activeWords } from "../i18n/useWords";
import { setupOpened } from "./groupSetup";
import { inSetupWindow } from "./setupWindow";

// The welcome (`groups/welcome/`): a few words on what your role can do, for
// a member who didn't set the group up, and whether their first open goes to
// it. The setter gets the setup pages instead (`groupSetup.ts`). Pure.

// Each names only what the role may do (care-groups.md); an easy role's pages are the timeline and Planner.
/** The welcome's text, or null for the setter, no role or one this build doesn't know. */
export const timelineWelcome = (
  {
    role,
    setsUp,
  }: {
    role: string | null | undefined;
    /** Whether this person sets the group up (`setsUpGroup`). */
    setsUp: boolean;
  },
  words: Words = activeWords(),
): string | null => (setsUp || !isGroupRoleName(role) ? null : words.of(shellPages)(`welcome.${role}`));

/**
 * Whether opening the group should go to the welcome page first: for a role
 * this build knows, not the person who sets the group up, still within the
 * window, when the settings are known (a new or wiped device never repeats it)
 * and the account has neither opened it nor dismissed the old welcome card
 * for this group.
 */
export const welcomeRedirect = ({
  groupId,
  role,
  setsUp,
  joinedAt,
  now,
  settingsKnown,
  settings,
}: {
  groupId: string;
  role: string | null | undefined;
  /** Whether this person sets the group up (`setsUpGroup`). */
  setsUp: boolean;
  joinedAt: string | null | undefined;
  now: number;
  settingsKnown: boolean;
  settings: Readonly<{ groupSetup: GroupSetup; setupDismissed: readonly string[] }>;
}): boolean =>
  settingsKnown &&
  !setsUp &&
  isGroupRoleName(role) &&
  inSetupWindow(joinedAt, now) &&
  !setupOpened(settings.groupSetup, groupId) &&
  !settings.setupDismissed.includes(groupId);
