import type { SyncDb } from "../sync/index";

import { refusalCode } from "../core/outboxRules";
import { rpc } from "../core/rpc";
import { errorText } from "../i18n/errorText";
import { discardWaiting } from "./uploadOutbox";

/**
 * Takes back the file `id` a save put on an entry that stays: one still waiting to upload goes from this device, one
 * uploaded is removed on the server. One somebody removed since is gone already. (An entry that goes takes its
 * uploaded files with it.)
 */
export async function takeFileBack(
  db: SyncDb,
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const waited = await discardWaiting(id);
  if (waited && !waited.confirmed && !waited.uploaded) return { ok: true };
  try {
    await rpc.documents.remove({ id }, { context: { forUser: db.userId } });
  } catch (error) {
    if (refusalCode(error) !== "documentService:notFound") return { ok: false, error: errorText(error) };
  }
  return { ok: true };
}
