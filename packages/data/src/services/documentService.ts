import type { GroupRoleName } from "../constants/roles";
import type { Tx } from "../db";
import type { RecipientDocument, TimelineEntryKind } from "../db/schema";
import type { FileOwner, ImageMime } from "../domain/documents/documentRules";
import type { ServiceContext } from "./types";

import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { dbMayFail, withTransaction } from "../db";
import { DOCUMENT_NAME_MAX, groupFileKeySchema, medicationTitle } from "../db/schema";
import {
  ASSISTANT_PICTURE_MAX_BYTES,
  audienceChoices,
  canHaveFiles,
  defaultAudienceFor,
  DISTURBING_REASON_MAX,
  DOCUMENT_MIMES,
  ENTRY_FILE_KIND,
  FILE_AUDIENCES,
  FILE_KEY_BYTES,
  FILE_NOTE_SUBJECTS,
  fileOwnerColumns,
  fileOwnerKey,
  fileOwnerOf,
  fileTextZSchema,
  GROUP_STORAGE_LIMIT,
  isImageMime,
  isTextFull,
  MAX_SEALED_BYTES,
  NOTE_FILE_KIND,
  PERSON_STORAGE_LIMIT,
  SEAL_OVERHEAD,
  STORED_DOCUMENT_KINDS,
  isRestorable,
  WRITERS_ONLY_KINDS,
} from "../domain/documents/documentRules";
import { FILE_AAD, open, PREVIEW_AAD, sealedIdOf, unwrapFileKey } from "../domain/documents/fileSeal";
import { sniffType } from "../domain/documents/sniffType";
import { canChangeEntryText } from "../domain/timeline/entryRules";
import { SYSTEM_USER } from "../constants";
import { isManagerRole, isWriterRole } from "../constants/roles";
import { isError, newError } from "../errors";
import { fileStore, keyService, LINK_SECONDS } from "../files";
import { logError } from "../logging";
import {
  careGroupModel,
  carePeriodModel,
  careRecipientModel,
  medicationModel,
  providerModel,
  recipientDocumentModel,
  recipientDocumentTextModel,
  timelineEntryModel,
  todoModel,
} from "../models";
import { isSystemUser } from "../permissions";
import { queueRemoval, removeQueued } from "./documentPurgeService";
import { actorRole } from "./emergencyContactService";
import { demoLocked } from "./demoLock";
import { invalid } from "./invalid";

// The recipient's documents (documents): the group's file key, adding a file
// (begin, the device's upload, confirm), download links, rename, the
// disturbing mark and the audience, remove and its Undo, and storage used.
// Every read goes through the model, which hides a file whose kind or
// audience leaves the actor out (`fileVisibleTo`). A file on an entry
// (`canHaveFiles`; the file's kind is `entry`) is added and removed by whoever
// may change the entry, one on a record's notes (kind `note`) by writers, and
// either is hidden while its owner is deleted. The device
// seals each file with its own key and wraps that key with the group's; the
// server keeps the group's key wrapped by the key service. It opens a file in
// one place only, `openForAssistant`: a picture, in memory, for one answer, never
// stored or logged. Storage keys are random ids.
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

/** Null when a member with `role` may give a file of `kind` the audience `audience`; else `audienceNotAllowed`. */
const audienceRefusal = (
  kind: RecipientDocument["kind"],
  audience: RecipientDocument["audience"],
  role: Parameters<typeof audienceChoices>[1],
) =>
  audienceChoices(kind, role).includes(audience)
    ? null
    : newError({ code: "documentService:audienceNotAllowed" });

/** The live entry a file may be on that the actor reads (in `groupId` when given), else not-found. */
const liveEntry = async (ctx: ServiceContext, entryId: string, tx?: Tx, groupId?: string) => {
  const entry = await timelineEntryModel.getById(entryId, { ...ctx, tx });
  if (isError(entry)) return entry;
  if (!entry || !canHaveFiles(entry.kind) || (groupId && entry.groupId !== groupId)) return notFound();
  return entry;
};

/** The models the records with files are read through: the actor's own reads, deleted ones hidden. */
const RECORD_MODELS = {
  provider: providerModel,
  medication: medicationModel,
  carePeriod: carePeriodModel,
  todo: todoModel,
} as const satisfies Record<(typeof FILE_NOTE_SUBJECTS)[number], unknown>;

/** What a file is on, live and read by the actor (in `groupId` when given), else not-found. */
const liveFileOwner = async (ctx: ServiceContext, owner: FileOwner, tx?: Tx, groupId?: string) => {
  if ("entryId" in owner) return liveEntry(ctx, owner.entryId, tx, groupId);
  const record = await RECORD_MODELS[owner.noteOf.subject].getById(owner.noteOf.id, { ...ctx, tx });
  if (isError(record)) return record;
  return record && (!groupId || record.groupId === groupId) ? record : notFound();
};

/**
 * Null when the actor may add, change, remove or bring back the files of
 * `owner`; else the refusal, not-found for a missing or deleted one. An
 * entry's: whoever may change it (`canChangeEntryText`: writers and an Easy
 * helper on one they created, while it isn't a rescheduled event). A
 * record's: writers, as its notes.
 */
const ownerRefusal = async (ctx: ServiceContext, owner: FileOwner, tx: Tx, groupId?: string) => {
  const notAllowed = () => newError({ code: "documentService:notAllowed" });
  if (!("entryId" in owner)) {
    const record = await liveFileOwner(ctx, owner, tx, groupId);
    if (isError(record)) return record;
    const role = await memberRole(ctx, record.groupId, tx);
    if (isError(role)) return role;
    return isWriterRole(role) ? null : notAllowed();
  }
  const entry = await liveEntry(ctx, owner.entryId, tx, groupId);
  if (isError(entry)) return entry;
  const may = await timelineEntryModel.mayChange(owner.entryId, "update", { ...ctx, tx });
  if (isError(may)) return may;
  return canChangeEntryText({ mayChange: may, deleted: false, entry }) ? null : notAllowed();
};

/** The record a file is on, as the API names it; null for an entry's file or a profile's document. */
const noteOfRow = (row: RecipientDocument) => {
  const owner = fileOwnerOf(row);
  return owner && "noteOf" in owner ? owner.noteOf : null;
};

/** A document as the API returns it: never its storage keys. */
export const toDocument = (row: RecipientDocument) => ({
  id: row.id,
  groupId: row.groupId,
  recipientId: row.recipientId,
  kind: row.kind,
  entryId: row.entryId,
  noteOf: noteOfRow(row),
  name: row.name,
  mime: row.mime,
  disturbingReason: row.disturbingReason,
  audience: row.audience,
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
 * first use. A new key is wrapped before the transaction that stores it opens
 * (no key-service wait inside it), and membership is checked again in it. Two
 * first calls at once store one key and both return it.
 */
export const groupKey = async (ctx: ServiceContext, groupId: string) => {
  const configured = storage();
  const found = await withTransaction(async (tx) => {
    const role = await memberRole(ctx, groupId, tx);
    if (isError(role)) return role;
    if (!configured) return unavailable();
    return readGroupKey(groupId, tx);
  }, ctx);
  if (isError(found)) return found;
  let wrapped = found;
  if (!configured) return unavailable();
  const keys = configured.keys;
  if (wrapped === null) {
    let made: string;
    try {
      made = await keys.wrap(new Uint8Array(randomBytes(FILE_KEY_BYTES)), groupId);
    } catch (cause) {
      return newError({ code: "documentService:keyUnavailable", cause });
    }
    const stored = await withTransaction(async (tx) => {
      // Asked again: the caller may have left the group while the key was wrapped.
      const role = await memberRole(ctx, groupId, tx);
      if (isError(role)) return role;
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
      return readGroupKey(groupId, tx);
    }, ctx);
    if (isError(stored)) return stored;
    if (stored === null) return newError({ code: "documentService:keyUnavailable" });
    wrapped = stored;
  }
  try {
    return await keys.unwrap(wrapped, groupId);
  } catch (cause) {
    return newError({ code: "documentService:keyUnavailable", cause });
  }
};

export const documentBeginZSchema = z
  .object({
    /** Made on the device: the file is sealed with it as associated data. */
    id: z.uuid(),
    groupId: z.uuid(),
    kind: z.enum(STORED_DOCUMENT_KINDS),
    /** The entry a file of kind `entry` is on; only with that kind. */
    entryId: z.uuid().nullish(),
    /** The record a file of kind `note` is on; only with that kind. */
    noteOf: z.object({ subject: z.enum(FILE_NOTE_SUBJECTS), id: z.uuid() }).nullish(),
    name: z.string().trim().min(1).max(DOCUMENT_NAME_MAX),
    /** Checked against the list here, so a type off it gets its own refusal. */
    mime: z.string().min(1).max(100),
    /** The sealed file's size, and its sealed preview's (none for a PDF). */
    fileBytes: z.number().int().positive(),
    previewBytes: z.number().int().positive().nullable().optional(),
    /** The file's key, wrapped by the group's key on the device. */
    wrappedKey: z.string().min(1).max(1000),
    /** Who sees the file; without one, the group's start for it (`defaultAudienceFor`). */
    audience: z.enum(FILE_AUDIENCES).optional(),
  })
  .refine((v) => (v.kind === ENTRY_FILE_KIND) === (v.entryId != null), {
    path: ["entryId"],
  })
  .refine((v) => (v.kind === NOTE_FILE_KIND) === (v.noteOf != null), {
    path: ["noteOf"],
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
  const file = await store.uploadUrl(row.fileKey, {
    type,
    bytes: row.fileBytes,
    expiresIn: LINK_SECONDS,
  });
  const preview =
    row.previewKey === null || row.previewBytes === null
      ? null
      : await store.uploadUrl(row.previewKey, { type, bytes: row.previewBytes, expiresIn: LINK_SECONDS });
  // The store's upload headers are the same for every link of one type.
  return { fileUploadUrl: file.url, previewUploadUrl: preview?.url ?? null, uploadHeaders: file.headers };
};

/**
 * Start adding a document (writers; a file on an entry or a record, whoever
 * may change its files, `ownerRefusal`): checks its type, the file cap and both
 * limits against the live documents, stores a `pending` row and returns the
 * links the device uploads the sealed file and preview to. A pending
 * document counts against the limits for an hour, until it is confirmed.
 * The same begin again, by its adder, gets fresh links for the same row: past
 * that hour it is held anew, once the limits are checked again; any other
 * taken id is `exists`. A picked audience must be one
 * the adder may give (`audienceChoices`); without one the file starts at the
 * group's (`defaultAudienceFor`), so the adder always sees what they added.
 */
export const begin = async (ctx: ServiceContext, input: DocumentBeginInput) => {
  const locked = demoLocked();
  if (locked) return locked;
  return withTransaction(async (tx) => {
    const parsed = documentBeginZSchema.safeParse(input);
    if (!parsed.success) return invalid("documentService:invalid", parsed.error);
    const { id, groupId, kind, name, mime, fileBytes, wrappedKey } = parsed.data;
    const previewBytes = parsed.data.previewBytes ?? null;
    const { entryId, noteOf } = parsed.data;
    const owner: FileOwner | null = entryId ? { entryId } : noteOf ? { noteOf } : null;

    const role = await memberRole(ctx, groupId, tx);
    if (isError(role)) return role;
    if (owner) {
      const refused = await ownerRefusal(ctx, owner, tx, groupId);
      if (refused) return refused;
    } else if (!isWriterRole(role)) return newError({ code: "documentService:notAllowed" });
    const picked = parsed.data.audience;
    if (picked) {
      const refused = audienceRefusal(kind, picked, role);
      if (refused) return refused;
    }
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
    const adding = fileBytes + (previewBytes ?? 0);
    /** Take the limits' locks and refuse what would go past one; nothing when it fits. */
    const limitRefusal = async () => {
      const locked = await recipientDocumentModel.lockLimits(groupId, actorId(ctx), tx);
      if (locked) return locked;
      const inGroup = await recipientDocumentModel.groupBytes(groupId, tx);
      if (isError(inGroup)) return inGroup;
      if (inGroup + adding > GROUP_STORAGE_LIMIT) return newError({ code: "documentService:groupFull" });
      const byPerson = await recipientDocumentModel.personBytes(actorId(ctx), tx);
      if (isError(byPerson)) return byPerson;
      if (byPerson + adding > PERSON_STORAGE_LIMIT) return newError({ code: "documentService:personFull" });
      return null;
    };
    if (taken) {
      // A retry of the adder's own begin gets fresh links for the same row. Within the
      // hold it still counts, so there's no new limit check; past it, it is checked and held anew.
      const pending = await recipientDocumentModel.ownPending(id, actorId(ctx), tx);
      if (isError(pending)) return pending;
      const own = pending?.row;
      const same =
        own &&
        own.groupId === groupId &&
        own.kind === kind &&
        fileOwnerKey(fileOwnerOf(own)) === fileOwnerKey(owner) &&
        own.name === name &&
        own.mime === mime &&
        own.fileBytes === fileBytes &&
        own.previewBytes === previewBytes &&
        own.wrappedKey === wrappedKey &&
        (picked === undefined || own.audience === picked);
      if (!same) return newError({ code: "documentService:exists" });
      if (pending.held) return { document: own, ...(await uploadLinks(configured.store, own)) };
      const full = await limitRefusal();
      if (full) return full;
      const renewed = await recipientDocumentModel.renewPending(id, actorId(ctx), tx);
      if (isError(renewed)) return renewed;
      if (!renewed) return newError({ code: "documentService:exists" });
      return { document: renewed, ...(await uploadLinks(configured.store, renewed)) };
    }

    let audience = picked;
    if (!audience) {
      const group = await careGroupModel.getById(groupId, { ...ctx, tx });
      if (isError(group)) return group;
      if (!group) return notFound();
      // Refused above for an adder with no choices; an error, should that ever change.
      const start = defaultAudienceFor(kind, group, role);
      if (!start) return newError({ code: "documentService:audienceNotAllowed" });
      audience = start;
    }

    const full = await limitRefusal();
    if (full) return full;

    const fileKey = randomUUID();
    const previewKey = previewBytes === null ? null : randomUUID();
    const data = {
      id,
      groupId,
      recipientId: recipient.id,
      kind,
      ...fileOwnerColumns(owner),
      name,
      mime,
      fileBytes,
      previewBytes,
      fileKey,
      previewKey,
      wrappedKey,
      audience,
    };
    // A file on an entry or a record is written for the actor, whom the table's permissions may refuse (checked above).
    const created = owner
      ? await recipientDocumentModel.createFor(actorId(ctx), data, tx)
      : await recipientDocumentModel.create({ ...ctx, tx, data });
    if (isError(created)) return created;
    if (!created) return notFound();

    return { document: created, ...(await uploadLinks(configured.store, created)) };
  }, ctx);
};

/**
 * Finish adding (the member who began it): each stored object must be the
 * size declared, and the document is `ready`. Otherwise the row goes, its
 * objects queued in the same transaction and removed after it commits, and it
 * is `sizeMismatch`. A ready document is returned as is, also when another
 * confirm made it ready first: only a confirm that deleted the row removes
 * its objects.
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
      if (isError(discarded)) return discarded;
      if (discarded) {
        const keys = [discarded.fileKey, discarded.previewKey];
        const queued = await queueRemoval(tx, keys);
        return queued ?? { row: null, mismatch: keys };
      }
      // Changed by someone else since it was read: made ready, or gone.
    } else {
      const marked = await recipientDocumentModel.markReady(id, tx);
      if (isError(marked)) return marked;
    }
    const ready = await recipientDocumentModel.getById(id, { ...ctx, tx });
    if (isError(ready)) return ready;
    return ready?.state === "ready" ? { row: ready, mismatch: null } : notFound();
  }, ctx);
  if (isError(res)) return res;
  if (res.mismatch) {
    // The row is gone (committed), so nothing points at these objects now;
    // one that fails to go stays queued for the purge.
    await removeQueued(store, res.mismatch);
    return newError({ code: "documentService:sizeMismatch" });
  }
  return res.row;
};

/**
 * Download links for a ready document's sealed file and preview, for a
 * member who sees its kind (others get not-found: the model's reads hide it).
 * A file on an entry or a record is not-found while that is deleted.
 */
export const links = async (ctx: ServiceContext, id: string) => {
  const configured = storage();
  const row = await recipientDocumentModel.getById(id, ctx);
  if (isError(row)) return row;
  if (!row || row.state !== "ready") return notFound();
  const owner = fileOwnerOf(row);
  if (owner) {
    const live = await liveFileOwner(ctx, owner);
    if (isError(live)) return live;
  }
  if (!configured) return unavailable();
  const { store } = configured;
  return {
    fileUrl: await store.downloadUrl(row.fileKey, LINK_SECONDS),
    previewUrl: row.previewKey === null ? null : await store.downloadUrl(row.previewKey, LINK_SECONDS),
    expiresIn: LINK_SECONDS,
  };
};

/**
 * Links to the sealed previews of those of `ids` that are ready, have one and
 * the actor may see (the model's reads), the files of a deleted entry or
 * record apart. The rest are left out, with no reason given.
 */
export const previewLinks = async (ctx: ServiceContext, ids: readonly string[]) => {
  const configured = storage();
  const rows = await recipientDocumentModel.list({
    ...ctx,
    filter: { id: { type: "inArray", value: [...new Set(ids)] } },
  });
  if (isError(rows)) return rows;
  if (!configured) return unavailable();
  const { store } = configured;
  const found = rows.data.flatMap((row) =>
    row.state === "ready" && row.previewKey !== null ? [{ row, previewKey: row.previewKey }] : [],
  );
  const previews: { id: string; previewUrl: string }[] = [];
  for (const groupId of new Set(found.map(({ row }) => row.groupId))) {
    const inGroup = found.filter(({ row }) => row.groupId === groupId);
    const owners = await liveOwners(
      ctx,
      groupId,
      inGroup.map(({ row }) => row),
    );
    if (isError(owners)) return owners;
    for (const { row, previewKey } of inGroup) {
      const owner = fileOwnerOf(row);
      if (owner && !owners.has(fileOwnerKey(owner))) continue;
      previews.push({ id: row.id, previewUrl: await store.downloadUrl(previewKey, LINK_SECONDS) });
    }
  }
  return { previews, expiresIn: LINK_SECONDS };
};

/**
 * Soft delete (writers; a file on an entry or a record: `ownerRefusal`). Its
 * bytes stay stored, so Undo can bring it back; it stops counting at once.
 */
export const remove = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const file = await recipientDocumentModel.getById(id, { ...ctx, tx });
    if (isError(file)) return file;
    const owner = file && fileOwnerOf(file);
    if (owner) {
      const refused = await ownerRefusal(ctx, owner, tx);
      if (refused) return refused;
      const removed = await recipientDocumentModel.removeFor(actorId(ctx), id, tx);
      return removed ?? notFound();
    }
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

export const documentUpdateZSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(DOCUMENT_NAME_MAX).optional(),
    /** Set: the picture is disturbing, and why; null clears the mark. */
    disturbingReason: z.string().trim().min(1).max(DISTURBING_REASON_MAX).nullable().optional(),
    /** Who sees the file: one the actor may give it (`audienceChoices`). */
    audience: z.enum(FILE_AUDIENCES).optional(),
  })
  .refine((v) => v.name !== undefined || v.disturbingReason !== undefined || v.audience !== undefined, {
    path: ["name"],
  });
export type DocumentUpdateInput = z.input<typeof documentUpdateZSchema>;

/** Null when the actor, of `role`, may change the document `file` (its name, mark, audience or read text); else the refusal. */
const changeRefusal = async (ctx: ServiceContext, file: RecipientDocument, role: GroupRoleName, tx: Tx) => {
  const owner = fileOwnerOf(file);
  if (owner) return ownerRefusal(ctx, owner, tx);
  return isWriterRole(role) ? null : newError({ code: "documentService:notAllowed" });
};

/** `first`: the text that came with the file, stored only where it has none, so one sent late never replaces a newer reading. */
export const documentTextZSchema = z
  .object({ id: z.uuid(), first: z.boolean().optional() })
  .and(fileTextZSchema);
export type DocumentTextInput = z.input<typeof documentTextZSchema>;

/**
 * Store the text read from a ready document, or replace it (read again), by
 * whoever may change the document (`changeRefusal`). It is seen by whoever
 * sees the file, and goes with it. A group whose other texts are full (`isTextFull`)
 * takes none but one no longer than the file has already.
 */
export const setText = (ctx: ServiceContext, input: DocumentTextInput) =>
  withTransaction(async (tx) => {
    const parsed = documentTextZSchema.safeParse(input);
    if (!parsed.success) return invalid("documentService:invalid", parsed.error);
    const { id, first, ...values } = parsed.data;
    const file = await recipientDocumentModel.getById(id, { ...ctx, tx });
    if (isError(file)) return file;
    if (!file || file.state !== "ready") return notFound();
    const role = await memberRole(ctx, file.groupId, tx);
    if (isError(role)) return role;
    const refused = await changeRefusal(ctx, file, role, tx);
    if (refused) return refused;
    // Two texts at once can't both take the last room.
    const locked = await recipientDocumentModel.lockLimits(file.groupId, actorId(ctx), tx);
    if (locked) return locked;
    const length = await recipientDocumentTextModel.groupTextLength(file.groupId, { of: id, tx });
    if (isError(length)) return length;
    if (isTextFull(length.others) && values.text.length > length.own)
      return newError({ code: "documentService:textFull" });
    const stored = await recipientDocumentTextModel.setFor(actorId(ctx), id, values, { tx, first });
    return stored ?? notFound();
  }, ctx);

/**
 * Rename a ready document, set or clear its disturbing mark (a picture's
 * only) or change its audience (to one the actor may give), by whoever may
 * remove it: writers on a profile kind, else `ownerRefusal`. Returns the changed fields.
 */
export const update = (ctx: ServiceContext, input: DocumentUpdateInput) =>
  withTransaction(async (tx) => {
    const parsed = documentUpdateZSchema.safeParse(input);
    if (!parsed.success) return invalid("documentService:invalid", parsed.error);
    const { id, name, disturbingReason, audience } = parsed.data;

    const file = await recipientDocumentModel.getById(id, { ...ctx, tx });
    if (isError(file)) return file;
    if (!file || file.state !== "ready") return notFound();
    const role = await memberRole(ctx, file.groupId, tx);
    if (isError(role)) return role;
    const refused = await changeRefusal(ctx, file, role, tx);
    if (refused) return refused;
    if (audience !== undefined) {
      const refused = audienceRefusal(file.kind, audience, role);
      if (refused) return refused;
    }
    if (disturbingReason != null && !isImageMime(file.mime))
      return newError({ code: "documentService:notImage" });

    // The table's update permission is the system's only, so the write runs for the actor (checked above).
    const updated = await recipientDocumentModel.updateFor(
      actorId(ctx),
      id,
      {
        ...(name === undefined ? {} : { name }),
        ...(disturbingReason === undefined ? {} : { disturbingReason }),
        ...(audience === undefined ? {} : { audience }),
      },
      tx,
    );
    if (isError(updated)) return updated;
    if (!updated) return notFound();
    return {
      id: updated.id,
      name: updated.name,
      disturbingReason: updated.disturbingReason,
      audience: updated.audience,
    };
  }, ctx);

/**
 * Bring back a removed document, as it was: the member who removed it (their
 * Undo), while they may still remove documents (`restoreOwnDelete`, in SQL), or
 * an owner or admin of its group, whoever removed it. Only within the 30 days
 * before the purge, only one the actor may see (`getById`: kind and audience),
 * and a file on an entry or a record only while that is live and they may
 * change its files (`ownerRefusal`). A live document is returned as is.
 */
export const restore = (ctx: ServiceContext, id: string) =>
  withTransaction(async (tx) => {
    const locked = await recipientDocumentModel.lockForRestore(id, tx);
    if (locked) return locked;
    const visible = await recipientDocumentModel.getById(id, { ...ctx, tx, includeDeleted: true });
    if (isError(visible)) return visible;
    if (!visible) return notFound();
    if (!visible.deletedAt) return visible;
    const own = visible.updatedBy === ctx.authUser?.id;
    if (!own) {
      const role = await memberRole(ctx, visible.groupId, tx);
      if (isError(role)) return role;
      if (!isManagerRole(role)) return newError({ code: "documentService:notYours" });
    }
    if (!isRestorable(visible.deletedAt)) return notFound();
    const owner = fileOwnerOf(visible);
    if (owner) {
      const refused = await ownerRefusal(ctx, owner, tx);
      if (refused) return refused;
    }
    const restored =
      own && !owner
        ? await recipientDocumentModel.restoreOwnDelete(id, {}, { ...ctx, tx })
        : await recipientDocumentModel.restoreFor(actorId(ctx), id, { removedBy: visible.updatedBy }, tx);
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

// ---------------------------------------------------------------------------
// A connected assistant's reads. The caller has checked that the group's owner
// and the member's consent allow files.
// ---------------------------------------------------------------------------

/** What a file is on, as an assistant is told: null for the profile's. */
export type AssistantFileOwner =
  | { type: "entry"; id: string; kind: TimelineEntryKind; title: string | null; occurredAt: string }
  | { type: "provider" | "medication" | "carePeriod" | "todo"; id: string; name: string };

/** A file as an assistant may know it: never its keys. */
export type AssistantFile = Pick<
  RecipientDocument,
  "id" | "kind" | "name" | "mime" | "createdAt" | "disturbingReason"
> & { on: AssistantFileOwner | null };

const NEVER_TO_ASSISTANTS: readonly RecipientDocument["kind"][] = WRITERS_ONLY_KINDS;

/** What each of `rows` is on, by `fileOwnerKey`: the live ones the actor reads. */
const liveOwners = async (ctx: ServiceContext, groupId: string, rows: readonly RecipientDocument[]) => {
  const owners = rows.flatMap((row) => fileOwnerOf(row) ?? []);
  const found = new Map<string, AssistantFileOwner>();
  const inGroup = (ids: string[]) => ({
    ...ctx,
    filter: {
      groupId: { type: "eq" as const, value: groupId },
      id: { type: "inArray" as const, value: [...new Set(ids)] },
    },
  });
  const add = (owner: FileOwner, on: AssistantFileOwner) => found.set(fileOwnerKey(owner), on);

  const entryIds = owners.flatMap((owner) => ("entryId" in owner ? [owner.entryId] : []));
  if (entryIds.length) {
    const entries = await timelineEntryModel.list(inGroup(entryIds));
    if (isError(entries)) return entries;
    for (const { id, kind, title, occurredAt } of entries.data)
      if (canHaveFiles(kind)) add({ entryId: id }, { type: "entry", id, kind, title, occurredAt });
  }
  const named = {
    provider: async (ids: string[]) => {
      const res = await providerModel.list(inGroup(ids));
      return isError(res) ? res : res.data.map((r) => ({ id: r.id, name: r.name }));
    },
    medication: async (ids: string[]) => {
      const res = await medicationModel.list(inGroup(ids));
      return isError(res) ? res : res.data.map((r) => ({ id: r.id, name: medicationTitle(r) }));
    },
    carePeriod: async (ids: string[]) => {
      const res = await carePeriodModel.list(inGroup(ids));
      return isError(res) ? res : res.data.map((r) => ({ id: r.id, name: r.label ?? r.type }));
    },
    todo: async (ids: string[]) => {
      const res = await todoModel.list(inGroup(ids));
      return isError(res) ? res : res.data.map((r) => ({ id: r.id, name: r.title }));
    },
  };
  for (const subject of FILE_NOTE_SUBJECTS) {
    const ids = owners.flatMap((owner) =>
      "noteOf" in owner && owner.noteOf.subject === subject ? [owner.noteOf.id] : [],
    );
    if (!ids.length) continue;
    const records = await named[subject](ids);
    if (isError(records)) return records;
    for (const { id, name } of records) add({ noteOf: { subject, id } }, { type: subject, id, name });
  }
  return found;
};

/** `rows` as an assistant may know them, without those whose entry or record is gone. */
const forAssistant = async (ctx: ServiceContext, groupId: string, rows: readonly RecipientDocument[]) => {
  const owners = await liveOwners(ctx, groupId, rows);
  if (isError(owners)) return owners;
  return rows.flatMap((row): AssistantFile[] => {
    const owner = fileOwnerOf(row);
    const on = owner ? (owners.get(fileOwnerKey(owner)) ?? null) : null;
    if (owner && !on) return [];
    const { id, kind, name, mime, createdAt, disturbingReason } = row;
    return [{ id, kind, name, mime, createdAt, disturbingReason, on }];
  });
};

/**
 * The group's files a member's assistant may know of, newest first: the ready
 * ones the member sees (kind and audience, in SQL), never an ID or insurance
 * file, and none whose entry or record is deleted. `on` narrows to the files
 * of one entry or record, by its id.
 */
export const listForAssistant = async (ctx: ServiceContext, groupId: string, on?: string) => {
  const rows = await recipientDocumentModel.list({
    ...ctx,
    filter: {
      groupId: { type: "eq", value: groupId },
      state: { type: "eq", value: "ready" },
      kind: { type: "notInArray", value: [...NEVER_TO_ASSISTANTS] },
    },
  });
  if (isError(rows)) return rows;
  const files = await forAssistant(ctx, groupId, rows.data);
  if (isError(files)) return files;
  return on ? files.filter((file) => file.on?.id === on) : files;
};

/** An opened picture; `preview` when it is the small one, the whole being too large to send. */
export type AssistantPicture = {
  mime: ImageMime;
  bytes: Uint8Array<ArrayBuffer>;
  preview: boolean;
};

/**
 * One file for a member's assistant, with its picture opened in memory (null
 * for a PDF). A file `listForAssistant` wouldn't list is not-found, whatever
 * the reason. A picture over `ASSISTANT_PICTURE_MAX_BYTES` opens as its
 * preview. The key service and the store are asked outside any transaction.
 */
export const openForAssistant = async (ctx: ServiceContext, groupId: string, id: string) => {
  const row = await recipientDocumentModel.getById(id, ctx);
  if (isError(row)) return row;
  if (!row || row.groupId !== groupId || row.state !== "ready" || NEVER_TO_ASSISTANTS.includes(row.kind))
    return notFound();
  const known = await forAssistant(ctx, groupId, [row]);
  if (isError(known)) return known;
  const [file] = known;
  if (!file) return notFound();
  if (!isImageMime(row.mime)) return { file, picture: null };

  const configured = storage();
  if (!configured) return unavailable();
  const cannotOpen = () => newError({ code: "connectorTool:pictureUnavailable" });
  /** Our side's failure: logged, as the member's assistant is told only that it can't be shown. */
  const failed = (cause: unknown) => {
    logError("documents: a picture didn't open for an assistant", cause, {
      actorId: actorId(ctx),
      groupId,
      recordId: id,
    });
    return cannotOpen();
  };
  const most = ASSISTANT_PICTURE_MAX_BYTES + SEAL_OVERHEAD;
  const preview = row.fileBytes > most;
  const storedKey = preview ? row.previewKey : row.fileKey;
  if (!storedKey || (preview && (row.previewBytes ?? 0) > most)) return cannotOpen();

  const key = await groupKey(ctx, groupId);
  if (isError(key)) return key;
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const sealed = await configured.store.read(storedKey);
    if (!sealed) return failed(new Error("Nothing is stored for a ready file"));
    const fileKey = await unwrapFileKey(new Uint8Array(key), row.wrappedKey, row.id);
    const aad = preview ? PREVIEW_AAD : FILE_AAD;
    bytes = await open(fileKey, sealed, aad(sealedIdOf(row)));
  } catch (cause) {
    return failed(cause);
  }
  // Only a real picture goes out: anything else stored as one (a PDF, say) doesn't.
  const mime = sniffType(bytes);
  if (!isImageMime(mime)) return cannotOpen();
  return { file, picture: { mime, bytes, preview } satisfies AssistantPicture };
};
