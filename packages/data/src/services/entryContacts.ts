import type { TimelineEntryMember, Tx } from "../db";
import type { EntryContact } from "../domain";

import { SYSTEM_USER } from "../constants";
import { isError } from "../errors";
import { providerModel } from "../models";

// The saved people without an account (providers) an entry's rows name.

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
