import type { SyncDb } from "../sync";

import { addFileToEntry } from "../documents/addFileToEntry";
import { wipedSince, wipesBegun } from "../documents/deviceFiles";
import { textRead } from "../documents/fileText";
import { papersPdfOnly } from "./pdfOnly";

/**
 * Stores a paper's chosen files on its written entry, one after another, in
 * the order chosen: each is kept on the device first (so a closed tab loses
 * none, and with no connection it waits to upload), then goes up by itself.
 * The text read of a file goes with it (`textRead`).
 * A refused one says so in a toast and the rest go on; the entry stays.
 * Signing out meanwhile stops them all, the ones not begun too: `since` is
 * `wipesBegun` when the save started, one for the whole batch.
 * Resolves to the ids of the files stored.
 */
export async function storePaperFiles(
  db: SyncDb,
  {
    groupId,
    entryId,
    files,
    since = wipesBegun(),
  }: { groupId: string; entryId: string; files: readonly File[]; since?: number },
): Promise<string[]> {
  const stored: string[] = [];
  for (const file of files) {
    if (wipedSince(db.userId, since)) break;
    const id = await addFileToEntry(db, {
      groupId,
      owner: { entryId },
      file,
      text: textRead(file),
      whenOffline: "wait",
      hold: true,
      since,
      pdfOnly: papersPdfOnly(),
    });
    if (id) stored.push(id);
  }
  return stored;
}
