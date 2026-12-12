import type { SyncDb } from "../sync/index";
import type { AddDocumentResult } from "./addDocument";

import { addDocument } from "./addDocument";
import { entryOnItsWay } from "./documents.sync";
import { drainOutbox } from "./uploadOutbox";

// Adding a file to a timeline entry. While the device still has changes to
// send, the entry itself may be among them (or was set aside, for Try again to
// send), and the server refuses a file on an entry it hasn't got: so the file
// waits in the outbox, whose drain leaves it alone until the entry is sent. (Apart from `addDocument`,
// which `uploadOutbox` imports.)

/**
 * Add `file` to entry `entryId`, named `name`: uploaded at once, or stored in
 * the outbox (`waiting`) when the device is offline, the entry may still be on
 * its way, or `hold` asks for it. One stored while online starts a drain, not
 * waited for.
 */
export async function addEntryFile(
  db: SyncDb,
  {
    groupId,
    entryId,
    name,
    file,
    forUser,
    hold = false,
  }: {
    groupId: string;
    entryId: string;
    name: string;
    file: Blob;
    forUser: string;
    /** Store it first, online with nothing to send too, so closing the tab can't lose it. */
    hold?: boolean;
  },
): Promise<AddDocumentResult> {
  const added = await addDocument(db, {
    groupId,
    target: { entryId },
    name,
    file,
    forUser,
    whenOffline: "wait",
    hold: hold || (await entryOnItsWay(db, entryId)),
  });
  if (added.ok && added.waiting && navigator.onLine) void drainOutbox(db, forUser);
  return added;
}
