import type { LocalDocument } from "./documents.sync";

import { rpc } from "../core/rpc";
import { syncUserId } from "../sync";
import { openKept, type OpenedFile } from "./deviceFiles";
import { FILE_AAD, open, sniffType, unwrapFileKey } from "./documentFile";
import { groupKeyFor } from "./groupKey";

// Opening a document: a copy this device keeps (or holds waiting to upload)
// opens first, with no connection or group key; otherwise the device asks for
// its download link, fetches the sealed file, unwraps the file key with the
// group's key and opens it. Either way the decrypted bytes become a blob URL
// of the row's own type, and only when the bytes say they are that type: a
// file that claims to be a photo but is something else never reaches an <img>
// or a new tab. The keys and bytes stay in memory; the caller revokes the URL.

export type OpenedDocument =
  | { ok: true; url: string }
  /** `mismatch`: its bytes aren't its type. `failed`: no link, no download or no key (offline, expired, removed). */
  | { ok: false; refusal: "mismatch" }
  | { ok: false; refusal: "failed"; error: unknown };

/** The document decrypted into a blob URL of its stored type, or why not. */
export async function openDocument(
  document: Pick<LocalDocument, "id" | "groupId" | "mime" | "wrappedKey">,
): Promise<OpenedDocument> {
  const { id, mime } = document;
  let bytes = (await keptCopy(id))?.file;
  if (!bytes) {
    try {
      bytes = await onlineBytes(document);
    } catch (error) {
      return { ok: false, refusal: "failed", error };
    }
  }
  if (sniffType(bytes) !== mime) return { ok: false, refusal: "mismatch" };
  return { ok: true, url: URL.createObjectURL(new Blob([bytes], { type: mime })) };
}

/**
 * The signed-in user's kept (or waiting) copy of document `id`, opened; null
 * when this device has none, or when it won't open (a device key that can't
 * unseal it, a failing IndexedDB), which is logged by id only so the caller
 * falls back to the server's copy with a trace.
 */
export async function keptCopy(id: string): Promise<OpenedFile | null> {
  const userId = syncUserId();
  if (!userId) return null;
  try {
    return await openKept(userId, id);
  } catch (error) {
    console.error(`Couldn't open document ${id}'s kept copy`, error);
    return null;
  }
}

/** The plain bytes fetched from the file store and opened with the group's key. */
async function onlineBytes({
  id,
  groupId,
  wrappedKey,
}: Pick<LocalDocument, "id" | "groupId" | "wrappedKey">) {
  const [groupKey, links] = await Promise.all([groupKeyFor(groupId), rpc.documents.links({ id })]);
  const response = await fetch(links.fileUrl);
  if (!response.ok) throw new Error(`The file's download answered ${response.status}`);
  const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
  return open(fileKey, new Uint8Array(await response.arrayBuffer()), FILE_AAD(id));
}
