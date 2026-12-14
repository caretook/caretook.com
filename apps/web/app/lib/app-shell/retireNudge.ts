import type { OfferedNudge } from "./setupNudges";

import { ORPCError } from "@orpc/client";
import { saveSettings } from "./me";

/**
 * Stop offering a nudge to this person for the group, on every device
 * (pending offline). Nothing waits for it; a refused save is logged, by code
 * and ids only.
 */
export const retireNudge = (userId: string, groupId: string, nudge: OfferedNudge) => {
  saveSettings(userId, { groupSetup: { [groupId]: { retired: [nudge] } } }).catch((e: unknown) =>
    console.error(`Couldn't retire ${nudge} for ${groupId}`, e instanceof ORPCError ? e.code : "unknown"),
  );
};

/**
 * History state on the link a member's invite message opens: the invite form
 * retires the message once it's really open. It names whom the message was
 * for, so an entry left in the history does nothing for the next person here.
 */
export const inviteNudgeState = (userId: string) => ({ inviteNudge: userId });

/** Whether this place was reached from `userId`'s own invite message. */
export const fromInviteNudge = (state: unknown, userId: string) =>
  (state as { inviteNudge?: unknown } | null)?.inviteNudge === userId;
