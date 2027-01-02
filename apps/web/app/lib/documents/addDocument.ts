import type { DocumentKind, FileAudience, FileOwner, FileText } from "@caretook/data/domain";
import type { SyncDb } from "../sync/index";
import type { FileRefusal } from "./documentFile";

import { ownerFileKind } from "@caretook/data/domain";
import { refusalCode, refuses } from "../core/outboxRules";
import { rpc } from "../core/rpc";
import { TEXT_AAD, wait, wipesBegun } from "./deviceFiles";
import { FILE_AAD, newFileKey, prepareFile, PREVIEW_AAD, seal, wrapFileKey } from "./documentFile";
import { waitForDocument } from "./documents.sync";
import { groupKeyFor } from "./groupKey";
import { inTime, uploadMs } from "./inTime";

// Adding a document, online: the device prepares the file (type, re-encoding,
// preview), seals it and its preview under a new file key, wraps that key
// under the group's key, then begins it on the server, uploads both sealed
// blobs to the links it hands back (with the headers the store asks for) and
// confirms it. Only ciphertext and the wrapped key leave the device; the keys
// stay in memory. With `whenOffline: "wait"`, a device offline, or one whose
// connection or store fails it at any step before `confirm` has answered, stores the sealed
// file in the outbox instead (`deviceFiles`' `wait`), and the outbox's drain
// (`uploadOutbox`) uploads it later. With `hold` it goes there without the
// server being asked at all. The text read from a file, where there is one,
// goes after it is confirmed; one that can't go then waits in the outbox.

export type AddDocumentResult =
  /** `arrived`: the ready row reached this device in time (false: it shows once the device catches up). */
  | { ok: true; id: string; arrived: boolean; waiting?: false }
  /** Stored in the outbox on this device, to upload at a later drain. */
  | { ok: true; id: string; arrived: false; waiting: true }
  /** The device refused the file. */
  | { ok: false; refusal: FileRefusal }
  /** The store didn't take document `id`'s blob, answering with HTTP `status`. */
  | { ok: false; refusal: "uploadFailed"; id: string; status: number }
  /** Any error from the server (its refusals, no connection, signed out, a fault). */
  | { ok: false; refusal: "failed"; error: unknown };

/** PUT one sealed blob to a link `begin` handed out; throws `UploadFailed` when the store says no, a network error when it takes too long. */
export const upload = async (
  url: string,
  headers: Record<string, string>,
  sealed: Uint8Array<ArrayBuffer>,
) => {
  const response = await inTime(
    (signal) =>
      fetch(url, {
        method: "PUT",
        body: sealed,
        headers: { ...headers, "content-type": "application/octet-stream" },
        signal,
      }),
    uploadMs(sealed.byteLength),
  );
  if (!response.ok) throw new UploadFailed(response.status);
};

/** The store answered an upload with HTTP `status`. */
export class UploadFailed extends Error {
  constructor(readonly status: number) {
    super(`The store answered ${status}`);
  }
}

/** Where a file goes: the profile's documents as `kind`, or the Files of an entry or a record. */
export type DocumentTarget = { kind: DocumentKind } | FileOwner;

/** What a file at `target` is on; null for a profile's document. */
export const ownerOf = (target: DocumentTarget): FileOwner | null => ("kind" in target ? null : target);

/** The stored kind and owner `begin` takes for `target`. */
const targetFields = (target: DocumentTarget) => {
  if ("kind" in target) return { kind: target.kind };
  return { kind: ownerFileKind(target), ...target };
};

/** What `begin` takes for a file at `target`, besides the sizes, mime and wrapped key. */
export const beginFields = ({
  id,
  groupId,
  target,
  name,
  audience,
}: {
  id: string;
  groupId: string;
  target: DocumentTarget;
  name: string;
  audience?: FileAudience;
}) => ({
  id,
  groupId,
  ...targetFields(target),
  name,
  ...(audience ? { audience } : {}),
});

/**
 * Add `file` to the group's documents at `target`, named `name`: prepared,
 * sealed and uploaded, then confirmed and waited for until it syncs back.
 * Each refusal is returned; nothing is stored on a refusal before `begin`.
 * With `whenOffline: "wait"`, no connection stores it to upload later; with
 * `hold`, it is stored to upload later, online too. `text` is stored beside it.
 */
export async function addDocument(
  db: SyncDb,
  {
    groupId,
    target,
    name,
    file,
    text,
    forUser,
    audience,
    whenOffline,
    hold = false,
    since = wipesBegun(),
  }: {
    groupId: string;
    target: DocumentTarget;
    name: string;
    file: Blob;
    /** What was read of the file, stored beside it once it is uploaded. */
    text?: FileText;
    forUser: string;
    /** Who can see it; left out, the server's default for the target. */
    audience?: FileAudience;
    /** `wait`: with no connection, keep it on this device and upload it later. */
    whenOffline?: "wait";
    /** Keep it on this device and upload it later, without asking the server now. */
    hold?: boolean;
    /** `wipesBegun` when the add started, if before this call: a wipe begun since keeps it out of the outbox. */
    since?: number;
  },
): Promise<AddDocumentResult> {
  const prepared = await prepareFile(file);
  if ("refusal" in prepared) return { ok: false, refusal: prepared.refusal };

  const id = crypto.randomUUID();
  const context = { context: { forUser } };
  const fileKey = newFileKey();
  const sealedFile = await seal(fileKey, prepared.bytes, FILE_AAD(id));
  const sealedPreview = prepared.preview ? await seal(fileKey, prepared.preview, PREVIEW_AAD(id)) : null;
  // Set once `begin` is asked, so a stored file repeats it with the same wrapped key.
  let begun: { at: number; wrappedKey: string } | undefined;
  // Once `confirm` is asked the server may have the file, its answer lost: taken off here, it goes there too.
  let confirming: true | undefined;
  /** Into the outbox; `uploaded`: the server has the file, and only its text is still to send. */
  const keepWaiting = async (uploaded?: true) => {
    const entry = { userId: forUser, id, groupId, mime: prepared.mime, target, name, audience, fileKey };
    const sealedText =
      text && (await seal(fileKey, new TextEncoder().encode(JSON.stringify(text)), TEXT_AAD(id)));
    return wait(
      { ...entry, file: sealedFile, preview: sealedPreview, ...(sealedText && { text: sealedText }) },
      { begun, since, uploaded, confirming },
    );
  };
  const toOutbox = async (): Promise<AddDocumentResult> => {
    const stored = await keepWaiting();
    if (!stored) return { ok: false, refusal: "failed", error: new Error("Signed out before it was stored") };
    return { ok: true, id, arrived: false, waiting: true };
  };

  if (hold || (whenOffline === "wait" && !navigator.onLine)) return toOutbox();
  try {
    const groupKey = await groupKeyFor(groupId);
    const wrappedKey = await wrapFileKey(groupKey, fileKey, id);
    begun = { at: Date.now(), wrappedKey };
    const begin = await inTime((signal) =>
      rpc.documents.begin(
        {
          ...beginFields({ id, groupId, target, name, audience }),
          mime: prepared.mime,
          fileBytes: sealedFile.byteLength,
          previewBytes: sealedPreview?.byteLength ?? null,
          wrappedKey,
        },
        { ...context, signal },
      ),
    );
    await upload(begin.fileUploadUrl, begin.uploadHeaders, sealedFile);
    if (sealedPreview && begin.previewUploadUrl)
      await upload(begin.previewUploadUrl, begin.uploadHeaders, sealedPreview);
    confirming = true;
    await inTime((signal) => rpc.documents.confirm({ id }, { ...context, signal }));
  } catch (e) {
    // The connection, the store or a fault of the server's failed it, not a refusal: it may be the only copy, so it goes up later.
    const passing = e instanceof UploadFailed ? !refuses(e.status) : !refusalCode(e);
    if (whenOffline === "wait" && passing) return toOutbox();
    if (e instanceof UploadFailed) return { ok: false, refusal: "uploadFailed", id, status: e.status };
    return { ok: false, refusal: "failed", error: e };
  }
  if (text)
    // The file is stored whatever becomes of its text.
    try {
      await inTime((signal) => rpc.documents.setText({ id, ...text, first: true }, { ...context, signal }));
    } catch (error) {
      console.warn(`Couldn't send the text read from document ${id}`, error);
      if (!refusalCode(error))
        await keepWaiting(true).catch((e: unknown) =>
          console.warn(`Couldn't keep the text read from document ${id}`, e),
        );
    }
  const arrived = await waitForDocument(db, id);
  return { ok: true, id, arrived };
}
