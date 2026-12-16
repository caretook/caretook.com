import type { GroupRecipient } from "../app-shell/groupContext";
import type { GroupRow } from "../care-groups/myGroups.sync";
import type { SyncDb } from "../sync/index";

import { toGroupContext } from "../app-shell/groupContext";
import { myGroupQuery } from "../care-groups/myGroups.sync";
import { readRows } from "../timeline/timeline.sync";

// Where the recipient lives (City, State and the time zone there) as the
// device has it: the home and zone every screen reads from the group context.
// Read-only here: writes are online, through `careGroup.saveRecipientHome`.

export type RecipientLocation = { city: string | null; state: string | null; timeZone: string | null };

export const toRecipientLocation = (recipient: GroupRecipient): RecipientLocation => ({
  city: recipient.home?.city || null,
  state: recipient.home?.state || null,
  timeZone: recipient.timeZone,
});

const POLL_MS = 150;

/**
 * After an online save, wait (up to `ms`) for it to sync back, so the page
 * shows it when the sheet closes. True once the device has every saved
 * field; false on a timeout (it shows when it lands).
 */
export const waitForRecipientLocation = async (
  db: SyncDb,
  groupId: string,
  saved: Partial<RecipientLocation>,
  ms = 5_000,
): Promise<boolean> => {
  const query = myGroupQuery(db.userId, groupId);
  const end = Date.now() + ms;
  for (;;) {
    const [row] = await readRows<GroupRow>(db, query);
    const recipient = row && toGroupContext(row, db.userId).recipient;
    const location = recipient && toRecipientLocation(recipient);
    if (
      location &&
      Object.entries(saved).every(([key, value]) => location[key as keyof RecipientLocation] === value)
    )
      return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};
