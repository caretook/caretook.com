import type { LocalDocument } from "./documents.sync";

import { sealedIdOf } from "@caretook/data/domain";
import { rpc } from "../core/rpc";
import { syncUserId } from "../sync";
import {
  openKept,
  openKeptPreview,
  previewGeneration,
  rememberedPreview,
  rememberPreview,
  type OpenedFile,
} from "./deviceFiles";
import { FILE_AAD, PREVIEW_AAD, open, sniffType, unwrapFileKey } from "./documentFile";
import { groupKeyFor } from "./groupKey";
import { startLooking } from "./previewLinks";

// Opening a document: a copy this device keeps (or holds waiting to upload)
// opens first, with no connection or group key; otherwise the device asks for
// its download link, fetches the sealed file, unwraps the file key with the
// group's key and opens it. Either way the decrypted bytes become a blob URL
// of the row's own type, and only when the bytes say they are that type: a
// file that claims to be a photo but is something else never reaches an <img>
// or a new tab. The keys and bytes stay in memory; the caller revokes the URL.
// The bytes open under the document's sealing id (`sealedIdOf`: another
// document's, when it shares that one's stored bytes); its file key unwraps
// under its own id.

export type OpenedDocument =
  /** `file`: the same bytes; the page may show the URL but not fetch it (the CSP). */
  | { ok: true; url: string; file: Blob }
  /** `mismatch`: its bytes aren't its type. `failed`: no link, no download or no key (offline, expired, removed). */
  | { ok: false; refusal: "mismatch" }
  | { ok: false; refusal: "failed"; error: unknown };

/** The document decrypted into a blob URL of its stored type, or why not. */
export async function openDocument(
  document: Pick<LocalDocument, "id" | "groupId" | "mime" | "wrappedKey" | "sealedAs">,
): Promise<OpenedDocument> {
  const { id, mime } = document;
  let bytes = (await keptCopy(id, sealedIdOf(document)))?.file;
  if (!bytes) {
    try {
      bytes = await onlineBytes(document);
    } catch (error) {
      return { ok: false, refusal: "failed", error };
    }
  }
  if (sniffType(bytes) !== mime) return { ok: false, refusal: "mismatch" };
  const file = new Blob([bytes], { type: mime });
  return { ok: true, url: URL.createObjectURL(file), file };
}

/**
 * The signed-in user's kept (or waiting) copy of document `id`, opened (a
 * kept copy under `sealedId`, the document's `sealedIdOf`); null
 * when this device has none, or when it won't open (a device key that can't
 * unseal it, a failing IndexedDB), which is logged by id only so the caller
 * falls back to the server's copy with a trace.
 */
export async function keptCopy(id: string, sealedId = id): Promise<OpenedFile | null> {
  const userId = syncUserId();
  if (!userId) return null;
  try {
    return await openKept(userId, id, sealedId);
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
  sealedAs,
}: Pick<LocalDocument, "id" | "groupId" | "wrappedKey" | "sealedAs">) {
  const [groupKey, links] = await Promise.all([groupKeyFor(groupId), rpc.documents.links({ id })]);
  const response = await fetch(links.fileUrl);
  if (!response.ok) throw new Error(`The file's download answered ${response.status}`);
  const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
  return open(fileKey, new Uint8Array(await response.arrayBuffer()), FILE_AAD(sealedIdOf({ id, sealedAs })));
}

/**
 * A document's decrypted preview: the memory cache, then this device's kept
 * (or waiting) preview, never its file, then the server's. Null when there is
 * none to show. What it opens is cached in memory by user and id, unless the
 * device's files were forgotten while it loaded (a sign-out).
 */
export async function loadPreview({
  id,
  groupId,
  previewKey,
  wrappedKey,
  sealedAs,
}: Pick<LocalDocument, "id" | "groupId" | "previewKey" | "wrappedKey" | "sealedAs">) {
  if (!previewKey) return null;
  const sealedId = sealedIdOf({ id, sealedAs });
  const generation = previewGeneration();
  const userId = syncUserId();
  if (userId) {
    const remembered = rememberedPreview(userId, id);
    if (remembered) return remembered;
  }
  const looking = startLooking();
  if (userId) {
    // A kept copy that won't open is logged by id and the server's is tried.
    try {
      const kept = await openKeptPreview(userId, id, sealedId);
      if (kept) {
        looking.done();
        rememberPreview(userId, id, kept, generation);
        return kept;
      }
    } catch (error) {
      console.error(`Couldn't open document ${id}'s kept copy`, error);
    }
  }
  const [groupKey, previewUrl] = await Promise.all([groupKeyFor(groupId), looking.link(id)]);
  const response = await fetch(previewUrl);
  if (!response.ok) throw new Error(`The preview's download answered ${response.status}`);
  const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
  const bytes = await open(fileKey, new Uint8Array(await response.arrayBuffer()), PREVIEW_AAD(sealedId));
  if (userId) rememberPreview(userId, id, bytes, generation);
  return bytes;
}
