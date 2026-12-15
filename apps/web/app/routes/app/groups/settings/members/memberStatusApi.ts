import type { MemberStatuses } from "./memberStatus";

import { isManagerRole } from "@caretook/data/permissions";
import { ORPCError } from "@orpc/client";
import { load } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";

/**
 * Each member's status by user id, or none (offline, or not an owner or
 * admin). A lost session, or someone else's, goes to sign-in.
 */
export const loadMemberStatuses = async (
  request: Request,
  forUser: string,
  groupId: string,
  myRole: string | null,
  online: boolean,
): Promise<MemberStatuses> => {
  if (!online || !isManagerRole(myRole)) return {};
  try {
    const rows = await load(
      request,
      rpc.careGroup.memberStatuses({ groupId }, { context: { forUser } }).catch(noneIfRefused),
    );
    return Object.fromEntries(
      rows.map((row) => [row.userId, { emailVerified: row.emailVerified, lastSignInAt: row.lastSignInAt }]),
    );
  } catch (e) {
    // Lost the connection since the page started loading: show none.
    if (e instanceof TypeError) return {};
    throw e;
  }
};

/** Lost the role since the page started loading: none (`load` would make it the group's error page). */
const noneIfRefused = (e: unknown) => {
  if (e instanceof ORPCError && (e.status === 403 || e.status === 404)) return [];
  throw e;
};
