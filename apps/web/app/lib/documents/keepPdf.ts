import type { FileText } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";

import { scan } from "@caretook/data/i18n";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { textOf } from "../i18n/text";
import { addEntryFile } from "./addEntryFile";
import { discardWaiting } from "./uploadOutbox";

/** A PDF that went to an entry's Files, or couldn't. `drop`: the entry is undone, so a copy still waiting to upload goes. */
export type KeptPdf = { kept: boolean; drop: () => Promise<void> };

/** The PDFs to keep with an entry; `textOf`: what was read of one, to store beside it. */
export type PdfsToKeep = { files: readonly File[]; textOf?: (file: File) => FileText | undefined };

/**
 * The PDF an entry was just read from, put in that entry's Files because the person ticked to keep it: the same
 * add as the Files band's, stored on the device first (sealed), so it never holds up the save. Its entry gone, an
 * uploaded one goes with it. `text`: what was read of it, stored beside it. It never throws: the entry is saved whatever becomes of the file, and `pdfSaid` says.
 */
export async function keepPdf(
  db: SyncDb,
  { groupId, entryId, file, text }: { groupId: string; entryId: string; file: File; text?: FileText },
): Promise<KeptPdf> {
  try {
    const added = await addEntryFile(db, {
      groupId,
      owner: { entryId },
      name: file.name.trim().slice(0, DOCUMENT_NAME_MAX).trim() || "PDF",
      file,
      text,
      forUser: db.userId,
      hold: true,
    });
    return {
      kept: added.ok,
      drop: async () => {
        if (added.ok) await discardWaiting(added.id);
      },
    };
  } catch (error) {
    // The device couldn't store it (its storage full or blocked).
    console.error("Couldn't keep a scanned PDF", error);
    return { kept: false, drop: () => Promise.resolve() };
  }
}

/** Each of an entry's PDFs kept, in their order: `kept` only where every one is. None for no files. */
export async function keepPdfs(
  db: SyncDb,
  { files, textOf, ...to }: { groupId: string; entryId: string } & PdfsToKeep,
): Promise<KeptPdf | undefined> {
  if (!files.length) return undefined;
  const all: KeptPdf[] = [];
  // One after the other: each stands in Files in the order it was scanned.
  for (const file of files) all.push(await keepPdf(db, { ...to, file, text: textOf?.(file) }));
  return {
    kept: all.every(({ kept }) => kept),
    drop: async () => void (await Promise.all(all.map(({ drop }) => drop()))),
  };
}

/** What the save's line says of the files. */
export const pdfSaid = (file: KeptPdf | undefined) =>
  file ? [textOf(scan)(file.kept ? "jot.pdfKept" : "jot.pdfNotKept")] : [];
