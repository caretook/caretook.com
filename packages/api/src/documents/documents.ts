import { documentBeginZSchema, documentService, documentUpdateZSchema } from "@caretook/data";
import { z } from "zod";
import { unwrap } from "../errors";
import { authedProcedure } from "../procedures";

// The recipient's documents: the group's file key, adding a file (begin, the
// upload, confirm), download links, rename and the disturbing mark, remove
// and its Undo, and storage used.
// Every call is online; devices list documents from what syncs to them. A
// non-member, or a member asking for a kind their role doesn't see, gets a
// 404; the wrong role a 403. Nothing here returns a storage key.

const id = z.uuid();
const documentInput = z.object({ id });
const groupInput = z.object({ groupId: id });

export const documents = {
  /** The group's file key (32 bytes, base64url), made on first use. Any member; kept in memory only. */
  groupKey: authedProcedure.input(groupInput).handler(async ({ context, input }) => {
    const key = unwrap(await documentService.groupKey(context, input.groupId));
    return { key: Buffer.from(key).toString("base64url") };
  }),

  /**
   * Start adding a document (owners, admins, caretakers): the sealed sizes,
   * type, wrapped key and, optionally, its audience (else the group's start). Returns the pending document, the links to PUT
   * the sealed file and preview to and the headers each PUT carries; then `confirm`.
   */
  begin: authedProcedure.input(documentBeginZSchema).handler(async ({ context, input }) => {
    const res = unwrap(await documentService.begin(context, input));
    return {
      document: documentService.toDocument(res.document),
      fileUploadUrl: res.fileUploadUrl,
      previewUploadUrl: res.previewUploadUrl,
      uploadHeaders: res.uploadHeaders,
    };
  }),

  /** Finish adding, once both uploads are done (the member who began it). */
  confirm: authedProcedure
    .input(documentInput)
    .handler(async ({ context, input }) =>
      documentService.toDocument(unwrap(await documentService.confirm(context, input.id))),
    ),

  /** Links to GET a ready document's sealed file and preview, for ten minutes. */
  links: authedProcedure
    .input(documentInput)
    .handler(async ({ context, input }) => unwrap(await documentService.links(context, input.id))),

  /**
   * Rename a document, mark a picture disturbing with a reason, clear the
   * mark (`disturbingReason: null`) or change its audience: whoever may
   * remove it. Returns the fields.
   */
  update: authedProcedure
    .input(documentUpdateZSchema)
    .handler(async ({ context, input }) => unwrap(await documentService.update(context, input))),

  /** Remove a document (writers); `restore` is its Undo. */
  remove: authedProcedure.input(documentInput).handler(async ({ context, input }) => {
    unwrap(await documentService.remove(context, input.id));
    return { id: input.id };
  }),

  /** Bring back a document the caller removed. */
  restore: authedProcedure
    .input(documentInput)
    .handler(async ({ context, input }) =>
      documentService.toDocument(unwrap(await documentService.restore(context, input.id))),
    ),

  /** The group's storage used and the caller's (across their groups), with the limits. Any member. */
  usage: authedProcedure
    .input(groupInput)
    .handler(async ({ context, input }) => unwrap(await documentService.usage(context, input.groupId))),

  /** The caller's storage used across their groups, with the limit; signed in, in a group or not. */
  myUsage: authedProcedure.handler(async ({ context }) => unwrap(await documentService.myUsage(context))),
};
