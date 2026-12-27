import type { SyncDb } from "../sync";

import { addFileToEntry } from "../documents/addFileToEntry";

/**
 * Stores a paper's chosen files on its written entry, one after another, in
 * the order chosen: each is kept on the device first (so a closed tab loses
 * none, and with no connection it waits to upload), then goes up by itself.
 * A refused one says so in a toast and the rest go on; the entry stays.
 * Resolves to the ids of the files stored.
 */
export async function storePaperFiles(
  db: SyncDb,
  { groupId, entryId, files }: { groupId: string; entryId: string; files: readonly File[] },
): Promise<string[]> {
  const stored: string[] = [];
  for (const file of files) {
    const id = await addFileToEntry(db, {
      groupId,
      owner: { entryId },
      file,
      whenOffline: "wait",
      hold: true,
    });
    if (id) stored.push(id);
  }
  return stored;
}
