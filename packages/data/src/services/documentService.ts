import type { Tx } from "../db";
import type { RecipientDocument } from "../db/schema";
import type { ServiceContext } from "./types";

import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { dbMayFail, withTransaction } from "../db";
import { DOCUMENT_NAME_MAX, groupFileKeySchema } from "../db/schema";
import {
  DOCUMENT_KINDS,
  DOCUMENT_MIMES,
  FILE_KEY_BYTES,
  GROUP_STORAGE_LIMIT,
  MAX_SEALED_BYTES,
  PERSON_STORAGE_LIMIT,
} from "../domain/documents/documentRules";
import { SYSTEM_USER } from "../constants";
import { isWriterRole } from "../constants/roles";
import { isError, newError } from "../errors";
import { fileStore, keyService, LINK_SECONDS } from "../files";
import { careRecipientModel, recipientDocumentModel } from "../models";
import { isSystemUser } from "../permissions";
import { actorRole } from "./emergencyContactService";
import { invalid } from "./invalid";

// The recipient's documents (documents): the group's file key, adding a file
// (begin, the device's upload, confirm), download links, remove and its Undo,
// and storage used. The device seals each file with its own key and wraps that
// key with the group's; the server keeps the group's key wrapped by the key
// service and never sees a file's bytes or key. Storage keys are random ids.
// Deployed without a file store or key service, adding and opening are
// refused (`storageUnavailable`).

export const schemaName = recipientDocumentModel.schemaName;

const notFound = () => newError({ code: "documentService:notFound" });
const unavailable = () => newError({ code: "documentService:storageUnavailable" });

/** The configured store and key service, or null when either is missing. */
const storage = () => {
  const store = fileStore();
  const keys = keyService();
  return store && keys ? { store, keys } : null;
};

/** The actor's role in the group, or not-found for a non-member (who learns nothing). */
const memberRole = async (ctx: ServiceContext, groupId: string, tx: Tx) => {
  const role = await actorRole(ctx, groupId, tx);
  if (isError(role)) return role;
  return role ?? notFound();
};

const actorId = (ctx: ServiceContext) => ctx.authUser?.id ?? SYSTEM_USER.id;

/** A document as the API returns it: never its storage keys. */
export const toDocument = (row: RecipientDocument) => ({
  id: row.id,
  groupId: row.groupId,
  recipientId: row.recipientId,
  kind: row.kind,
  name: row.name,
  mime: row.mime,
  fileBytes: row.fileBytes,
  previewBytes: row.previewBytes,
  wrappedKey: row.wrappedKey,
  state: row.state,
  deletedAt: row.deletedAt,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
});

const readGroupKey = async (groupId: string, tx: Tx) => {
  const rows = await dbMayFail(
    () =>
      tx
        .select({ wrappedKey: groupFileKeySchema.wrappedKey })
        .from(groupFileKeySchema)
        .where(eq(groupFileKeySchema.groupId, groupId)),
    "baseModel:get",
    { schemaName: "groupFileKeySchema" },
  );
  return isError(rows) ? rows : (rows[0]?.wrappedKey ?? null);
};

/**
 * The group's file key, for any member: 32 bytes, made, wrapped and stored on
 * first use. Two first calls at once store one key and both return it.
 */
export const groupKey = (ctx: ServiceContext, groupId: string) =>
  withTransaction(async (tx) => {
    const role = await memberRole(ctx, groupId, tx);
    if (isError(role)) return role;
    const configured = storage();
    if (!configured) return unavailable();

    let wrapped = await readGroupKey(groupId, tx);
    if (isError(wrapped)) return wrapped;
    if (wrapped === null) {
      const made = configured.keys.wrap(new Uint8Array(randomBytes(FILE_KEY_BYTES)), groupId);
      const inserted = await dbMayFail(
        () =>
          tx
            .insert(groupFileKeySchema)
            .values({ groupId, wrappedKey: made })
            .onConflictDoNothing({ target: groupFileKeySchema.groupId }),
        "baseModel:create",
        { schemaName: "groupFileKeySchema" },
      );
      if (isError(inserted)) return inserted;
      wrapped = await readGroupKey(groupId, tx);
      if (isError(wrapped)) return wrapped;
      if (wrapped === null) return newError({ code: "documentService:keyUnavailable" });
    }
    try {
      return configured.keys.unwrap(wrapped, groupId);
    } catch {
      return newError({ code: "documentService:keyUnavailable" });
    }
  }, ctx);

export const documentBeginZSchema = z.object({
  /** Made on the device: the file is sealed with it as associated data. */
  id: z.uuid(),
  groupId: z.uuid(),
  kind: z.enum(DOCUMENT_KINDS),
  name: z.string().trim().min(1).max(DOCUMENT_NAME_MAX),
  /** Checked against the list here, so a type off it gets its own refusal. */
  mime: z.string().min(1).max(100),
  /** The sealed file's size, and its sealed preview's (none for a PDF). */
  fileBytes: z.number().int().positive(),
  previewBytes: z.number().int().positive().nullable().optional(),
  /** The file's key, wrapped by the group's key on the device. */
  wrappedKey: z.string().min(1).max(1000),
});
export type DocumentBeginInput = z.input<typeof documentBeginZSchema>;

const isDocumentMime = (mime: string): mime is (typeof DOCUMENT_MIMES)[number] =>
  (DOCUMENT_MIMES as readonly string[]).includes(mime);

/** Signed links the device PUTs a document's sealed file and preview to. */
const uploadLinks = async (
  store: NonNullable<ReturnType<typeof fileStore>>,
  row: Pick<RecipientDocument, "fileKey" | "fileBytes" | "previewKey" | "previewBytes">,
) => {
  const type = "application/octet-stream";
  const fileUploadUrl = await store.uploadUrl(row.fileKey, {
    type,
    bytes: row.fileBytes,
    expiresIn: LINK_SECONDS,
  });
  const previewUploadUrl =
    row.previewKey === null || row.previewBytes === null
      ? null
      : await store.uploadUrl(row.previewKey, { type, bytes: row.previewBytes, expiresIn: LINK_SECONDS });
  return { fileUploadUrl, previewUploadUrl };
};

/**
 * Start adding a document (writers): checks its type, the file cap and both
 * limits against the live documents, stores a `pending` row and returns the
 * links the device uploads the sealed file and preview to. A pending
 * document counts against the limits for an hour, until it is confirmed.
 * The same begin again, by its adder within that hour, gets fresh links for
 * the same row; any other taken id is `exists`.
 */
export const begin = (ctx: ServiceContext, input: DocumentBeginInput) =>
  withTransaction(async (tx) => {
    const parsed = documentBeginZSchema.safeParse(input);
    if (!parsed.success) return invalid("documentService:invalid", parsed.error);
    const { id, groupId, kind, name, mime, fileBytes, wrappedKey } = parsed.data;
    const previewBytes = parsed.data.previewBytes ?? null;

    const role = await memberRole(ctx, groupId, tx);
    if (isError(role)) return role;
    if (!isWriterRole(role)) return newError({ code: "documentService:notAllowed" });
    const configured = storage();
    if (!configured) return unavailable();
    if (!isDocumentMime(mime)) return newError({ code: "documentService:notAllowedType" });
    if (fileBytes > MAX_SEALED_BYTES || (previewBytes ?? 0) > MAX_SEALED_BYTES)
      return newError({ code: "documentService:tooLarge" });

    const recipient = await careRecipientModel.get({
      ...ctx,
      tx,
      filter: { groupId: { type: "eq", value: groupId } },
    });
    if (isError(recipient)) return recipient;
    if (!recipient) return notFound();
    const taken = await recipientDocumentModel.exists(id, tx);
    if (isError(taken)) return taken;
    if (taken) {
      // A retry of the adder's own begin gets fresh links for the same row,
      // with no new limit check: the row still counts while within the hold.
      const own = await recipientDocumentModel.ownPending(id, actorId(ctx), tx);
      if (isError(own)) return own;
      const same =
        own &&
        own.groupId === groupId &&
        own.kind === kind &&
        own.name === name &&
        own.mime === mime &&
        own.fileBytes === fileBytes &&
        own.previewBytes === previewBytes &&
        own.wrappedKey === wrappedKey;
      if (!same) return newError({ code: "documentService:exists" });
      return { document: own, ...(await uploadLinks(configured.store, own)) };
    }

    const adding = fileBytes + (previewBytes ?? 0);
    const locked = await recipientDocumentModel.lockLimits(groupId, actorId(ctx), tx);
    if (locked) return locked;
    const inGroup = await recipientDocumentModel.groupBytes(groupId, tx);
    if (isError(inGroup)) return inGroup;
    if (inGroup + adding > GROUP_STORAGE_LIMIT) return newError({ code: "documentService:groupFull" });
    const byPerson = await recipientDocumentModel.personBytes(actorId(ctx), tx);
    if (isError(byPerson)) return byPerson;
    if (byPerson + adding > PERSON_STORAGE_LIMIT) return newError({ code: "documentService:personFull" });

    const fileKey = randomUUID();
    const previewKey = previewBytes === null ? null : randomUUID();
    const created = await recipientDocumentModel.create({
      ...ctx,
      tx,
      data: {
        id,
        groupId,
        recipientId: recipient.id,
        kind,
        name,
        mime,
        fileBytes,
        previewBytes,
        fileKey,
        previewKey,
        wrappedKey,
      },
    });
    if (isError(created)) return created;
    if (!created) return notFound();

    return { document: created, ...(await uploadLinks(configured.store, created)) };
  }, ctx);

/**
 * Finish adding (the member who began it): each stored object must be the
 * size declared, and the document is `ready`. Otherwise the row and its
 * objects go, and it is `sizeMismatch`. A ready document is returned as is.
 */
export const confirm = async (ctx: ServiceContext, id: string) => {
  const configured = storage();
  if (!configured) return unavailable();
  const { store } = configured;
  const res = await withTransaction(async (tx) => {
    const row = await recipientDocumentModel.getById(id, { ...ctx, tx });
    if (isError(row)) return row;
    if (!row) return notFound();
    if (row.createdBy !== ctx.authUser?.id && !isSystemUser(ctx.authUser))
      return newError({ code: "documentService:notAdder" });
    if (row.state === "ready") return { row, mismatch: null };

    const storedFile = await store.head(row.fileKey);
    const storedPreview = row.previewKey === null ? null : await store.head(row.previewKey);
    if (storedFile !== row.fileBytes || storedPreview !== row.previewBytes) {
      const discarded = await recipientDocumentModel.discardPending(id, tx);
      if (discarded) return discarded;
      return { row: null, mismatch: [row.fileKey, row.previewKey].filter((key) => key !== null) };
    }
    const marked = await recipientDocumentModel.markReady(id, tx);
    if (marked) return marked;
    const ready = await recipientDocumentModel.getById(id, { ...ctx, tx });
    if (isError(ready)) return ready;
    return ready ? { row: ready, mismatch: null } : notFound();
  }, ctx);
  if (isError(res)) return res;
  if (res.mismatch) {
    // The row is gone (committed), so nothing points at these objects now.
    for (const key of res.mismatch) await store.remove(key);
    return newError({ code: "documentService:sizeMismatch" });
  }
  return res.row;
};

/**
 * Download links for a ready document's sealed file and preview, for a
 * member who sees its kind (others get not-found: the model's reads hide it).
 */
export const links = async (ctx: ServiceContext, id: string) => {
  const configured = storage();
  const row = await recipientDocumentModel.getById(id, ctx);
  if (isError(row)) return row;
  if (!row || row.state !== "ready") return notFound();
  if (!configured) return unavailable();
  const { store } = configured;
  return {
    fileUrl: await store.downloadUrl(row.fileKey, LINK_SECONDS),
    previewUrl: row.previewKey === null ? null : await store.downloadUrl(row.previewKey, LINK_SECONDS),
    expiresIn: LINK_SECONDS,
  };
};

/** Soft delete (writers). Its bytes stay stored, so Undo can bring it back; it stops counting at once. */
export const remove = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const res = await recipientDocumentModel.remove({
      ...ctx,
      tx,
      filter: { id: { type: "eq", value: id } },
    });
    if (!isError(res) || res.code !== "baseModel:remove:nothingRemoved") return res;
    const visible = await recipientDocumentModel.getById(id, { ...ctx, tx });
    if (isError(visible)) return visible;
    return visible ? newError({ code: "documentService:notAllowed" }) : notFound();
  }, ctx);

/**
 * Undo of one's own remove: the same document back, as it was. Only the
 * member who removed it, while they may still remove documents
 * (`restoreOwnDelete`, in SQL). A live document is returned as is.
 */
export const restore = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const locked = await recipientDocumentModel.lockForRestore(id, tx);
    if (locked) return locked;
    const visible = await recipientDocumentModel.getById(id, { ...ctx, tx, includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    if (!visible.deletedAt) return visible;
    if (visible.updatedBy !== ctx.authUser?.id) return newError({ code: "documentService:notYours" });
    const restored = await recipientDocumentModel.restoreOwnDelete(id, {}, { ...ctx, tx });
    if (isError(restored)) return restored;
    return restored ?? newError({ code: "documentService:notAllowed" });
  }, ctx);

/** The group's bytes and the caller's (across their groups), with each limit, for any member. */
export const usage = (ctx: ServiceContext, groupId: string) =>
  withTransaction(async (tx) => {
    const role = await memberRole(ctx, groupId, tx);
    if (isError(role)) return role;
    const group = await recipientDocumentModel.groupBytes(groupId, tx);
    if (isError(group)) return group;
    const person = await recipientDocumentModel.personBytes(actorId(ctx), tx);
    if (isError(person)) return person;
    return {
      group: { bytes: group, limit: GROUP_STORAGE_LIMIT },
      person: { bytes: person, limit: PERSON_STORAGE_LIMIT },
    };
  }, ctx);

/** The caller's bytes across every group they add to, with the person limit; no group needed. */
export const myUsage = async (ctx: ServiceContext) => {
  const bytes = await recipientDocumentModel.personBytes(actorId(ctx));
  if (isError(bytes)) return bytes;
  return { bytes, limit: PERSON_STORAGE_LIMIT };
};
