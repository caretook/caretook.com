import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { NoteDocParts } from "~/lib/live-notes/notes.sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { SyncDb } from "~/lib/sync";

import { memberContactId } from "@caretook/data/schema";
import { loadMemberDetailRows } from "~/lib/care-groups/members.sync";
import { readNoteStart } from "~/lib/live-notes/notes.sync";
import { linkedContactsQuery } from "~/lib/providers/providers.sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/** A notes document as the page opens it. */
export type NoteStart = { hasDocument: boolean; initial: NoteDocParts };

/** The contact whose notes and tags are the member's: the first saved, else the one the app would make. */
export const mainContactId = (groupId: string, userId: string, contacts: readonly { id: string }[]) =>
  contacts[0]?.id ?? memberContactId(groupId, userId);

/** The group's members, the saved contacts linked to this one, and each one's notes. All local. */
export async function loadPerson(db: SyncDb, groupId: string, userId: string) {
  const query = linkedContactsQuery(groupId, userId);
  const [memberRows, contactRows] = await Promise.all([
    loadMemberDetailRows(db, groupId),
    readRows<ProviderRow>(db, query),
  ]);
  const ids = new Set([mainContactId(groupId, userId, contactRows), ...contactRows.map(({ id }) => id)]);
  const notes = await Promise.all(
    [...ids].map(async (id): Promise<[string, NoteStart]> => [id, await readNoteStart(db, id, groupId)]),
  );
  return { memberRows, contactRows, notes: new Map(notes) } satisfies {
    memberRows: MemberDetailRow[];
    contactRows: ProviderRow[];
    notes: Map<string, NoteStart>;
  };
}
