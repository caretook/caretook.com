import type { Provider, TimelineEntryMember, Tx } from "../db";
import type { EntryContact } from "../domain";

import { SYSTEM_USER } from "../constants";
import { isError } from "../errors";
import { isPersonType } from "../db/schema";
import { careGroupMemberModel, providerModel } from "../models";

// The saved people (providers) an entry's rows, or a todo, name.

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

/** Which of `contacts` are linked to a current member of their group: the member's id by the contact's. */
const membersOf = async (tx: Tx, contacts: readonly Provider[]) => {
  const naming = contacts.flatMap(({ id, groupId, memberUserId }) =>
    memberUserId ? [{ id, groupId, memberUserId }] : [],
  );
  if (!naming.length) return new Map<string, string>();
  const members = await careGroupMemberModel.list({
    authUser: SYSTEM_USER,
    tx,
    filter: {
      groupId: { type: "inArray", value: [...new Set(naming.map((c) => c.groupId))] },
      userId: { type: "inArray", value: [...new Set(naming.map((c) => c.memberUserId))] },
    },
  });
  if (isError(members)) return members;
  return new Map(
    naming
      .filter((c) => members.data.some((m) => m.groupId === c.groupId && m.userId === c.memberUserId))
      .map((c) => [c.id, c.memberUserId]),
  );
};

/**
 * The rows with who each `contactId` names, and the member they are linked to:
 * null for a saved person deleted since, who holds nothing.
 */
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
    const members = await membersOf(tx, found.data);
    if (isError(members)) return members;
    for (const { id, name, type } of found.data)
      live.set(id, { name, type, memberId: members.get(id) ?? null });
  }
  return rows.map((row) => ({ ...row, contact: (row.contactId && live.get(row.contactId)) || null }));
};

/** `withContacts` for one row. */
export const withContact = async <Row extends Pick<TimelineEntryMember, "contactId">>(tx: Tx, row: Row) => {
  const rows = await withContacts(tx, [row]);
  return isError(rows) ? rows : rows[0]!;
};

export type LinkWithContact = TimelineEntryMember & { contact: EntryContact | null };
