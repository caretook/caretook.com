import type { GroupRecipient } from "../app-shell/groupContext";
import type { GroupRow } from "../care-groups/myGroups.sync";
import type { SyncDb } from "../sync/index";
import type { HomeAddressRow } from "./homeAddress.sync";

import { toGroupContext } from "../app-shell/groupContext";
import { myGroupQuery } from "../care-groups/myGroups.sync";
import { readRows } from "../timeline/timeline.sync";
import { loadHomeAddressRows } from "./homeAddress.sync";

// Where the recipient lives as the device has it: the City, State and time
// zone every screen reads from the group context, with the street and ZIP from
// their own row, which only writers' devices have.
// Read-only here: writes are online, through `careGroup.saveRecipientHome`.

export type RecipientLocation = {
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  timeZone: string | null;
};

/** The group context's home and zone, and the address row (none until someone saves a street or ZIP). */
export const toRecipientLocation = (
  recipient: GroupRecipient,
  address: HomeAddressRow | undefined,
): RecipientLocation => ({
  street: address?.street || null,
  city: recipient.home?.city || null,
  state: recipient.home?.state || null,
  zip: address?.zip || null,
  timeZone: recipient.timeZone,
});

const POLL_MS = 150;

/**
 * After an online save, wait (up to `ms`) for it to sync back, so the page
 * shows it when the sheet closes. True once the device has every saved
 * field, which can be on two rows that land apart; false on a timeout (it shows when it lands).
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
    const [[row], [address]] = await Promise.all([
      readRows<GroupRow>(db, query),
      loadHomeAddressRows(db, groupId),
    ]);
    const recipient = row && toGroupContext(row, db.userId).recipient;
    const location = recipient && toRecipientLocation(recipient, address);
    if (
      location &&
      Object.entries(saved).every(([key, value]) => location[key as keyof RecipientLocation] === value)
    )
      return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};
