import type { TimelineEntryMember, Tx } from "../db";
import type { EntryContact } from "../domain";

import { SYSTEM_USER } from "../constants";
import { isError } from "../errors";
import { isPersonType } from "../db/schema";
import { providerModel } from "../models";

// The saved people without an account (providers) an entry's rows name.

/**
 * The live saved person `contactId` of the group, a person and never a place,
 * or null. `copied`: named already, so one made a place since stays. Their row
 * is held until `tx` ends, so a delete of them waits and then sees what names them.
 */
export const holdContact = async (
  tx: Tx,
  groupId: string,
  contactId: string,
  { copied = false }: { copied?: boolean } = {},
) => {
  const contact = await providerModel.lockLive(contactId, tx, "share");
  if (isError(contact) || !contact) return contact;
  return contact.groupId === groupId.toLowerCase() && (copied || isPersonType(contact.type)) ? contact : null;
};

/** The rows with who each `contactId` names: null for a saved person deleted since, who holds nothing. */
export const withContacts = async <Row extends Pick<TimelineEntryMember, "contactId">>(
  tx: Tx,
  rows: readonly Row[],
) => {
  const ids = [...new Set(rows.flatMap(({ contactId }) => contactId ?? []))];
  const live = new Map<string, EntryContact>();
  if (ids.length) {
    // The rows are the caller's to read, and so is whoever they name.
    const found = await providerModel.list({
      authUser: SYSTEM_USER,
      tx,
      filter: { id: { type: "inArray", value: ids } },
    });
    if (isError(found)) return found;
    for (const { id, name, type } of found.data) live.set(id, { name, type });
  }
  return rows.map((row) => ({ ...row, contact: (row.contactId && live.get(row.contactId)) || null }));
};

export type LinkWithContact = TimelineEntryMember & { contact: EntryContact | null };
