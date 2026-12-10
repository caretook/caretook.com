import type { DocumentKind } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";
import type { FileRefusal } from "./documentFile";

import { ORPCError } from "@orpc/client";
import { rpc } from "../core/rpc";
import { FILE_AAD, newFileKey, prepareFile, PREVIEW_AAD, seal, wrapFileKey } from "./documentFile";
import { waitForDocument } from "./documents.sync";
import { groupKeyFor } from "./groupKey";

// Adding a document, online: the device prepares the file (type, re-encoding,
// preview), seals it and its preview under a new file key, wraps that key
// under the group's key, then begins it on the server, uploads both sealed
// blobs to the links it hands back and confirms it. Only ciphertext and the
// wrapped key leave the device; the keys stay in memory.

/** The service's refusals while adding, by the part of their code after `documentService:`. */
export const SERVER_REFUSALS = [
  "storageUnavailable",
  "tooLarge",
  "notAllowedType",
  "groupFull",
  "personFull",
  "notAllowed",
  "sizeMismatch",
  "keyUnavailable",
] as const;
export type ServerRefusal = (typeof SERVER_REFUSALS)[number];

/** Why the device didn't add the document. `uploadFailed`: the store didn't take a blob. */
export type DeviceRefusal = FileRefusal | "uploadFailed";

export type AddDocumentResult =
  /** `arrived`: the ready row reached this device in time (false: it shows once the device catches up). */
  | { ok: true; id: string; arrived: boolean }
  | { ok: false; refusal: DeviceRefusal }
  /** The service's refusal, or `failed`: anything else (no connection, signed out, a server fault). */
  | { ok: false; refusal: ServerRefusal | "failed"; error: unknown };

const serverRefusal = (e: unknown): ServerRefusal | null => {
  if (!(e instanceof ORPCError)) return null;
  const code = (e.data as { code?: unknown } | undefined)?.code;
  if (typeof code !== "string" || !code.startsWith("documentService:")) return null;
  const part = code.slice("documentService:".length);
  return SERVER_REFUSALS.find((r) => r === part) ?? null;
};

const upload = async (url: string, sealed: Uint8Array<ArrayBuffer>) => {
  const response = await fetch(url, {
    method: "PUT",
    body: sealed,
    headers: { "content-type": "application/octet-stream" },
  });
  if (!response.ok) throw new UploadFailed();
};

class UploadFailed extends Error {}

/**
 * Add `file` to the group's documents as `kind`, named `name`: prepared,
 * sealed and uploaded, then confirmed and waited for until it syncs back.
 * Each refusal is returned; nothing is stored on a refusal before `begin`.
 */
export async function addDocument(
  db: SyncDb,
  {
    groupId,
    kind,
    name,
    file,
    forUser,
  }: { groupId: string; kind: DocumentKind; name: string; file: Blob; forUser: string },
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
        kind,
        name,
        mime: prepared.mime,
        fileBytes: sealedFile.byteLength,
        previewBytes: sealedPreview?.byteLength ?? null,
        wrappedKey,
      },
      context,
    );
    await upload(begun.fileUploadUrl, sealedFile);
    if (sealedPreview && begun.previewUploadUrl) await upload(begun.previewUploadUrl, sealedPreview);
    await rpc.documents.confirm({ id }, context);
  } catch (e) {
    if (e instanceof UploadFailed) return { ok: false, refusal: "uploadFailed" };
    const refusal = serverRefusal(e);
    if (refusal) return { ok: false, refusal, error: e };
    return { ok: false, refusal: "failed", error: e };
  }
  const arrived = await waitForDocument(db, id);
  return { ok: true, id, arrived };
}
