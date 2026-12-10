import type { DocumentKind, FileAudience } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";
import type { FileRefusal } from "./documentFile";

import { ENTRY_FILE_KIND } from "@caretook/data/domain";
import { rpc } from "../core/rpc";
import { FILE_AAD, newFileKey, prepareFile, PREVIEW_AAD, seal, wrapFileKey } from "./documentFile";
import { waitForDocument } from "./documents.sync";
import { groupKeyFor } from "./groupKey";

// Adding a document, online: the device prepares the file (type, re-encoding,
// preview), seals it and its preview under a new file key, wraps that key
// under the group's key, then begins it on the server, uploads both sealed
// blobs to the links it hands back (with the headers the store asks for) and
// confirms it. Only ciphertext and the wrapped key leave the device; the keys
// stay in memory.

export type AddDocumentResult =
  /** `arrived`: the ready row reached this device in time (false: it shows once the device catches up). */
  | { ok: true; id: string; arrived: boolean }
  /** The device refused the file. */
  | { ok: false; refusal: FileRefusal }
  /** The store didn't take document `id`'s blob, answering with HTTP `status`. */
  | { ok: false; refusal: "uploadFailed"; id: string; status: number }
  /** Any error from the server (its refusals, no connection, signed out, a fault). */
  | { ok: false; refusal: "failed"; error: unknown };

const upload = async (url: string, headers: Record<string, string>, sealed: Uint8Array<ArrayBuffer>) => {
  const response = await fetch(url, {
    method: "PUT",
    body: sealed,
    headers: { ...headers, "content-type": "application/octet-stream" },
  });
  if (!response.ok) throw new UploadFailed(response.status);
};

class UploadFailed extends Error {
  constructor(readonly status: number) {
    super(`The store answered ${status}`);
  }
}

/** Where a file goes: the profile's documents as `kind`, or a note's or event's Files. */
export type DocumentTarget = { kind: DocumentKind } | { entryId: string };

/**
 * Add `file` to the group's documents at `target`, named `name`: prepared,
 * sealed and uploaded, then confirmed and waited for until it syncs back.
 * Each refusal is returned; nothing is stored on a refusal before `begin`.
 */
export async function addDocument(
  db: SyncDb,
  {
    groupId,
    target,
    name,
    file,
    forUser,
    audience,
  }: {
    groupId: string;
    target: DocumentTarget;
    name: string;
    file: Blob;
    forUser: string;
    /** Who can see it; left out, the server's default for the target. */
    audience?: FileAudience;
  },
): Promise<AddDocumentResult> {
  const prepared = await prepareFile(file);
  if ("refusal" in prepared) return { ok: false, refusal: prepared.refusal };

  const id = crypto.randomUUID();
  const context = { context: { forUser } };
  try {
    const groupKey = await groupKeyFor(groupId);
    const fileKey = newFileKey();
    const sealedFile = await seal(fileKey, prepared.bytes, FILE_AAD(id));
    const sealedPreview = prepared.preview ? await seal(fileKey, prepared.preview, PREVIEW_AAD(id)) : null;
    const wrappedKey = await wrapFileKey(groupKey, fileKey, id);

    const begun = await rpc.documents.begin(
      {
        id,
        groupId,
        ...("entryId" in target ? { kind: ENTRY_FILE_KIND, entryId: target.entryId } : { kind: target.kind }),
        name,
        ...(audience ? { audience } : {}),
        mime: prepared.mime,
        fileBytes: sealedFile.byteLength,
        previewBytes: sealedPreview?.byteLength ?? null,
        wrappedKey,
      },
      context,
    );
    await upload(begun.fileUploadUrl, begun.uploadHeaders, sealedFile);
    if (sealedPreview && begun.previewUploadUrl)
      await upload(begun.previewUploadUrl, begun.uploadHeaders, sealedPreview);
    await rpc.documents.confirm({ id }, context);
  } catch (e) {
    if (e instanceof UploadFailed) return { ok: false, refusal: "uploadFailed", id, status: e.status };
    return { ok: false, refusal: "failed", error: e };
  }
  const arrived = await waitForDocument(db, id);
  return { ok: true, id, arrived };
}
