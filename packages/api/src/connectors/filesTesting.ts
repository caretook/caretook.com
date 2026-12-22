// Test-only (integration tests): files as a member's device adds them, sealed,
// stored on the local stand-in (`FILES_DIR`) and confirmed, for the tools that
// read them. Never imported by app code.
import type { AuthUser } from "@caretook/data";
import type { FileAudience, FileOwner, StoredDocumentKind } from "@caretook/data/domain";

import { asLocalFileStore, documentService, fileStore, isError, writeLocal } from "@caretook/data";
import { FILE_AAD, PREVIEW_AAD, seal, wrapFileKey } from "@caretook/data/domain";
import { randomBytes, randomUUID } from "node:crypto";
import { clientFor } from "../testing";

/** Bytes that start as a PNG does; the rest is made up, padded to `size`. */
export const png = (label: string, size = 0) => {
  const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(label)];
  const bytes = new Uint8Array(Math.max(size, head.length));
  bytes.set(head);
  return bytes;
};

export type SealedFile = {
  name: string;
  kind?: StoredDocumentKind;
  /** What it is on; none: the profile. */
  on?: FileOwner;
  audience?: FileAudience;
  mime?: string;
  bytes: Uint8Array<ArrayBuffer>;
  preview?: Uint8Array<ArrayBuffer>;
};

/** Add a file to the group as `authUser`'s device does: its id. */
export const addSealedFile = async (
  authUser: AuthUser,
  groupId: string,
  { name, on, kind = "other", audience = "everyone", mime = "image/png", bytes, preview }: SealedFile,
) => {
  const api = clientFor(authUser);
  const key = await documentService.groupKey({ authUser }, groupId);
  if (isError(key)) throw new Error(`fixture failed: ${key.code}`);
  const id = randomUUID();
  const fileKey = new Uint8Array(randomBytes(32));
  const sealed = await seal(fileKey, bytes, FILE_AAD(id));
  const small = preview ? await seal(fileKey, preview, PREVIEW_AAD(id)) : null;
  const begun = await api.documents.begin({
    id,
    groupId,
    kind: on ? ("entryId" in on ? "entry" : "note") : kind,
    name,
    mime,
    fileBytes: sealed.byteLength,
    previewBytes: small?.byteLength ?? null,
    wrappedKey: await wrapFileKey(new Uint8Array(key), fileKey, id),
    audience,
    ...on,
  });
  const put = (url: string, stored: Uint8Array) =>
    writeLocal(
      asLocalFileStore(fileStore())!.dir,
      new URL(url, "http://x").pathname.split("/").pop()!,
      stored,
    );
  await put(begun.fileUploadUrl, sealed);
  if (small) await put(begun.previewUploadUrl!, small);
  await api.documents.confirm({ id });
  return id;
};
