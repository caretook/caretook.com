import type { LocalDocument } from "./documents.sync";

import { refusalCode } from "../core/outboxRules";
import { rpc } from "../core/rpc";
import { errorText } from "../i18n/errorText";
import { stillOnce } from "../paperwork/readPaper";
import { textRead } from "./fileText";
import { openDocument } from "./openDocument";

/**
 * A kept file read again: the file as opened, or why there is no text: it wouldn't open, or gave no words. `full`:
 * the group's search takes no more words, as the server says it: the text just read wasn't stored, and the one it
 * had, if any, stays.
 */
export type ReadAgain = { ok: true; file: File; full?: string } | { ok: false; why: "failed" | "noWords" };

/**
 * Read a kept file again on this device, and store its text in place of what was read before (online). A file
 * that gives no words now leaves the text it had. Nothing else is written: what the words say is the entry's own
 * check's to suggest. A refused store throws, as every call does, but for a full one: the file was read all the same.
 */
export async function readAgain(
  document: LocalDocument,
  { canCapture, forUser }: { canCapture: boolean; forUser: string },
): Promise<ReadAgain> {
  const opened = await openDocument(document);
  if (!opened.ok) {
    // Only the document's id and the error are logged, never its bytes.
    if (opened.refusal === "failed")
      console.error(`Couldn't open document ${document.id} to read it`, opened.error);
    return { ok: false, why: "failed" };
  }
  // The bytes themselves: the page's policy lets nothing fetch a blob's URL.
  URL.revokeObjectURL(opened.url);
  const file = new File([opened.file], document.name, { type: document.mime });
  await stillOnce(file, canCapture);
  const text = textRead(file);
  if (!text) return { ok: false, why: "noWords" };
  try {
    await rpc.documents.setText({ id: document.id, ...text }, { context: { forUser } });
  } catch (error) {
    if (refusalCode(error) !== "documentService:textFull") throw error;
    return { ok: true, file, full: errorText(error) };
  }
  return { ok: true, file };
}
