import type { LocalDocument } from "./documents.sync";

import { rpc } from "../core/rpc";
import { stillOnce } from "../paperwork/readPaper";
import { textRead } from "./fileText";
import { openDocument } from "./openDocument";

/** A kept file read again: the file as opened, or why there is no text: it wouldn't open, or gave no words. */
export type ReadAgain = { ok: true; file: File } | { ok: false; why: "failed" | "noWords" };

/**
 * Read a kept file again on this device, and store its text in place of what was read before (online). A file
 * that gives no words now leaves the text it had. Nothing else is written: what the words say is the entry's own
 * check's to suggest. A refused store throws, as every call does.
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
  let file: File;
  try {
    const bytes = await (await fetch(opened.url)).blob();
    file = new File([bytes], document.name, { type: document.mime });
  } finally {
    URL.revokeObjectURL(opened.url);
  }
  await stillOnce(file, canCapture);
  const text = textRead(file);
  if (!text) return { ok: false, why: "noWords" };
  await rpc.documents.setText({ id: document.id, ...text }, { context: { forUser } });
  return { ok: true, file };
}
