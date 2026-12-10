import type { LocalDocument } from "./documents.sync";

import { rpc } from "../core/rpc";
import { FILE_AAD, open, sniffType, unwrapFileKey } from "./documentFile";
import { groupKeyFor } from "./groupKey";

// Opening a document, online: the device asks for its download link, fetches
// the sealed file, unwraps the file key with the group's key and opens it.
// The decrypted bytes become a blob URL of the row's own type, and only when
// the bytes say they are that type: a file that claims to be a photo but is
// something else never reaches an <img> or a new tab. The keys and bytes
// stay in memory; the caller revokes the URL.

export type OpenedDocument =
  | { ok: true; url: string }
  /** `mismatch`: its bytes aren't its type. `failed`: no link, no download or no key (offline, expired, removed). */
  | { ok: false; refusal: "mismatch" }
  | { ok: false; refusal: "failed"; error: unknown };

/** The document decrypted into a blob URL of its stored type, or why not. */
export async function openDocument(
  document: Pick<LocalDocument, "id" | "groupId" | "mime" | "wrappedKey">,
): Promise<OpenedDocument> {
  const { id, groupId, mime, wrappedKey } = document;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const [groupKey, links] = await Promise.all([groupKeyFor(groupId), rpc.documents.links({ id })]);
    const response = await fetch(links.fileUrl);
    if (!response.ok) throw new Error(`The file's download answered ${response.status}`);
    const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
    bytes = await open(fileKey, new Uint8Array(await response.arrayBuffer()), FILE_AAD(id));
  } catch (error) {
    return { ok: false, refusal: "failed", error };
  }
  if (sniffType(bytes) !== mime) return { ok: false, refusal: "mismatch" };
  return { ok: true, url: URL.createObjectURL(new Blob([bytes], { type: mime })) };
}
