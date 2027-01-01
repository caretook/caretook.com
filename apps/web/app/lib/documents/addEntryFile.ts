import type { FileOwner, FileText } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";
import type { AddDocumentResult } from "./addDocument";

import { addDocument } from "./addDocument";
import { waitingFile, wipesBegun } from "./deviceFiles";
import { ownerOnItsWay } from "./documents.sync";
import { drainOutbox } from "./uploadOutbox";

// Adding a file to a timeline entry or a record (a provider, medication, care
// period or todo). While the device still has changes to send, the entry or
// record itself may be among them (or was set aside, for Try again to send),
// and the server refuses a file on one it hasn't got: so the file waits in the
// outbox, whose drain leaves it alone until its owner is sent. (Apart from `addDocument`,
// which `uploadOutbox` imports.)

/**
 * Whether PowerSync's last try to reach the server failed: to connect, or, with
 * its stream still up, to send a change. False while a first connection is
 * still being made. (Errors cross from its worker by name, not class.)
 */
const syncUnreachable = (db: SyncDb) => {
  const { connected, downloadError, uploadError } = db.powersync.currentStatus;
  return connected ? uploadError?.name === "TypeError" : !!downloadError;
};

/**
 * Add `file` to the entry or record `owner`, named `name`: uploaded at once, or stored in
 * the outbox (`waiting`) when the device is offline, the owner may still be on
 * its way, or `hold` asks for it. One stored while online starts a drain, not
 * waited for. `onUnreachable` is called once when a stored file can't go up now
 * for want of a connection: at once when that's known, else after the drain.
 */
export async function addEntryFile(
  db: SyncDb,
  {
    groupId,
    owner,
    name,
    file,
    text,
    forUser,
    hold = false,
    onUnreachable,
    onRefused,
    since = wipesBegun(),
  }: {
    groupId: string;
    owner: FileOwner;
    name: string;
    file: Blob;
    /** What was read of it (`addDocument`'s `text`). */
    text?: FileText;
    forUser: string;
    /** Store it first, online with nothing to send too, so closing the tab can't lose it. */
    hold?: boolean;
    onUnreachable?: () => void;
    /** Called once when the server refuses a stored file on its first try, with the refusal's code. */
    onRefused?: (code: string) => void;
    /** `wipesBegun` when the add started (`addDocument`'s `since`). */
    since?: number;
  },
): Promise<AddDocumentResult> {
  const add = { groupId, target: owner, name, file, text, forUser, whenOffline: "wait", since } as const;
  const owed = await ownerOnItsWay(db, owner);
  const added = await addDocument(db, { ...add, hold: hold || owed }).catch((error: unknown) => {
    // The device can't store it (full, blocked): the server still can, if it has what the file is on.
    if (!hold || owed || !navigator.onLine) throw error;
    console.warn("Couldn't store a file before its upload; it uploads at once", error);
    return addDocument(db, add);
  });
  if (!added.ok || !added.waiting) return added;
  const known = !navigator.onLine || syncUnreachable(db);
  if (known) onUnreachable?.();
  if (navigator.onLine)
    void drainOutbox(db, forUser)
      .then(async (reached) => {
        const entry = await waitingFile(forUser, added.id);
        if (entry?.refused) onRefused?.(entry.refused);
        if (known || reached) return;
        // This one may have gone up before the connection went.
        if (entry && !entry.confirmed && !entry.uploaded && !entry.refused) onUnreachable?.();
      })
      .catch((error: unknown) => console.warn("Couldn't tell whether a stored file went up", error));
  return added;
}
