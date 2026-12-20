import { countWaiting, syncUserId } from "../sync";
import { waitingCount } from "../documents/deviceFiles";
import { waitingReportCount } from "../app-shell/waitingReports";
import { OWNER_KEY } from "./keptMark";
import { readItem } from "./storedItem";

/**
 * What signing `userId` out on a page outside /app would lose: their changes
 * waiting to upload, files and problem reports. No screen there has the copy
 * open, so its file is opened to count, and only when the copy is theirs
 * (someone else's isn't this person's to be asked about). Null for a page that
 * doesn't know who it shows (no answer from the server): the copy's owner, as
 * the sign-out wipes theirs; with no owner either (an ended session leaves
 * files behind, and reports), all that waits, whoever's, as it wipes that too.
 * A copy being wiped for someone else is still its owner's until that's done,
 * as it is to `takeFile` (sync/client.ts). Rejects when something can't be counted.
 */
export const unsentOnDevice = async (userId: string | null): Promise<number> => {
  // Stored as `leaving:<owner>` (sync/ownCopy.ts) during a wipe, with nothing after it for an unknown one.
  const owner = syncUserId() ?? (readItem(OWNER_KEY)?.replace(/^leaving:/, "") || null);
  const whose = userId ?? owner;
  const [changes, files] = await Promise.all([
    owner !== null && owner === whose ? countWaiting() : 0,
    waitingCount(whose),
  ]);
  return changes + files + waitingReportCount(whose);
};
