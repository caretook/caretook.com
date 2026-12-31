import type { GroupRoleName } from "../../constants/roles";
import type { TimelineEntryKind } from "../../db/schema/timeline/timelineEntry";

import { z } from "zod";
import { isManagerRole, isWriterRole } from "../../constants/roles";

import { DAY_MS } from "../core/time";
import { MAX_FILE_BYTES, MAX_FILE_SIZE_TEXT, MB } from "./fileLimit";
import { canReadRecipient } from "../profiles/profileVisibility";

// What a care recipient's documents may be and who sees them: the kinds, the
// file types the store keeps and the size limits. Pure and client-safe:
// screens, services and the schema's checks all use it.

/** What a document is: an ID, an insurance card, a DNR or advance directive, or anything else. */
export const DOCUMENT_KINDS = ["id", "insurance", "directive", "other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** The stored kind of a file on a timeline entry (not one of the profile's kinds). */
export const ENTRY_FILE_KIND = "entry";

/**
 * The stored kind of a file on a record's notes (`FILE_NOTE_SUBJECTS`). Not a
 * note on the timeline: that is an entry, and its files are `ENTRY_FILE_KIND`.
 */
export const NOTE_FILE_KIND = "note";

/** The records whose notes and pages take files. */
export const FILE_NOTE_SUBJECTS = ["provider", "medication", "carePeriod", "todo"] as const;
export type FileNoteSubject = (typeof FILE_NOTE_SUBJECTS)[number];

/** What a file is on, when it isn't the profile's: a timeline entry, or a record's notes. */
export type FileOwner = { entryId: string } | { noteOf: { subject: FileNoteSubject; id: string } };

/** The stored columns that name a file's owner: at most one is set. */
export type FileOwnerColumns = {
  entryId: string | null;
  providerId: string | null;
  medicationId: string | null;
  carePeriodId: string | null;
  todoId: string | null;
};

/** The column naming each record. */
export const FILE_NOTE_COLUMNS = {
  provider: "providerId",
  medication: "medicationId",
  carePeriod: "carePeriodId",
  todo: "todoId",
} as const satisfies Record<FileNoteSubject, keyof FileOwnerColumns>;

/** The stored kind of a file on `owner`. */
export const ownerFileKind = (owner: FileOwner): StoredDocumentKind =>
  "entryId" in owner ? ENTRY_FILE_KIND : NOTE_FILE_KIND;

/** The columns naming `owner`; none set for a profile's document (null). */
export const fileOwnerColumns = (owner: FileOwner | null): FileOwnerColumns => {
  const columns: FileOwnerColumns = {
    entryId: null,
    providerId: null,
    medicationId: null,
    carePeriodId: null,
    todoId: null,
  };
  if (!owner) return columns;
  if ("entryId" in owner) return { ...columns, entryId: owner.entryId };
  return { ...columns, [FILE_NOTE_COLUMNS[owner.noteOf.subject]]: owner.noteOf.id };
};

/** What a stored file is on; null for a profile's document. */
export const fileOwnerOf = (row: FileOwnerColumns): FileOwner | null => {
  if (row.entryId) return { entryId: row.entryId };
  for (const subject of FILE_NOTE_SUBJECTS) {
    const id = row[FILE_NOTE_COLUMNS[subject]];
    if (id) return { noteOf: { subject, id } };
  }
  return null;
};

/** One text per owner, to compare two by (null, a profile's document, has its own). */
export const fileOwnerKey = (owner: FileOwner | null) => {
  if (!owner) return "profile";
  return "entryId" in owner ? `entry:${owner.entryId}` : `${owner.noteOf.subject}:${owner.noteOf.id}`;
};

/**
 * How long a removed file, or a deleted entry's or record's file, is kept before the purge
 * deletes it for good: until then it can be restored.
 */
export const PURGE_AFTER_MS = 30 * DAY_MS;

/** Whether a file removed at `deletedAt` (ISO 8601) can still be restored at `now`. */
export const isRestorable = (deletedAt: string, now: number = Date.now()) =>
  now - Date.parse(deletedAt) < PURGE_AFTER_MS;

/**
 * The timeline entries files go on. Apart from the kinds with live text
 * (`NOTE_DOCUMENT_KINDS`): a symptom, vital or dose takes files but has no live document.
 */
export const ENTRY_FILE_KINDS = [
  "note",
  "event",
  "labResults",
  "paperwork",
  "symptom",
  "vital",
  "dose",
] as const satisfies readonly TimelineEntryKind[];

/** Whether an entry of `kind` may have files. */
export const canHaveFiles = (kind: string): kind is (typeof ENTRY_FILE_KINDS)[number] =>
  ENTRY_FILE_KINDS.some((k) => k === kind);

/** The kinds with files but no page of their own: their files open over the timeline, and their rows say how many. */
export const SHEET_FILE_KINDS = [
  "symptom",
  "vital",
  "dose",
] as const satisfies readonly (typeof ENTRY_FILE_KINDS)[number][];

/** Whether an entry of `kind` has its files in sheets over the timeline. */
export const hasFilesSheet = (kind: string | null | undefined): kind is (typeof SHEET_FILE_KINDS)[number] =>
  SHEET_FILE_KINDS.some((k) => k === kind);

/**
 * The kinds whose timeline rows say how many files they hold: those with a files sheet, and
 * paperwork, whose files are what it keeps (its row says so; they open on its page).
 */
export const ROW_FILE_KINDS = [
  ...SHEET_FILE_KINDS,
  "paperwork",
] as const satisfies readonly (typeof ENTRY_FILE_KINDS)[number][];

/** Every kind a stored document has: the profile's kinds, an entry's file and a file on a record's notes. */
export const STORED_DOCUMENT_KINDS = [...DOCUMENT_KINDS, ENTRY_FILE_KIND, NOTE_FILE_KIND] as const;
export type StoredDocumentKind = (typeof STORED_DOCUMENT_KINDS)[number];

/** The kinds only those who read the recipient's details see (as insurance on the profile). */
export const WRITERS_ONLY_KINDS = ["id", "insurance"] as const satisfies readonly DocumentKind[];

type Role = GroupRoleName | null | undefined;

/**
 * Whether a member with `role` sees documents of `kind`: every kind for those
 * who read the recipient's details, else all but the writers-only kinds. An
 * entry's files, and a record's, are every member's. Non-members see none.
 */
export const documentVisibleTo = (kind: StoredDocumentKind, role: Role) => {
  if (!role) return false;
  if (kind === ENTRY_FILE_KIND || kind === NOTE_FILE_KIND) return true;
  if (canReadRecipient(role, "details")) return true;
  return !WRITERS_ONLY_KINDS.some((k) => k === kind);
};

/**
 * Who among a group's members a file is for, widest first: every member,
 * writers and above, or admins and above. Each file has one; the group keeps a
 * starting one for profile documents and one for every other file.
 */
export const FILE_AUDIENCES = ["everyone", "writers", "admins"] as const;
export type FileAudience = (typeof FILE_AUDIENCES)[number];

/** Whether a member with `role` is in `audience`. Non-members are in none. */
export const audienceIncludes = (audience: FileAudience, role: Role) => {
  if (!role) return false;
  if (audience === "writers") return isWriterRole(role);
  if (audience === "admins") return isManagerRole(role);
  return true;
};

/**
 * Whether a member with `role` sees a file: its kind's rule (`documentVisibleTo`)
 * and its audience both let them in. The one rule the model, the service and
 * the device read.
 */
export const fileVisibleTo = (file: { kind: StoredDocumentKind; audience: FileAudience }, role: Role) =>
  documentVisibleTo(file.kind, role) && audienceIncludes(file.audience, role);

/**
 * The audiences a member with `role` may give a file of `kind`, widest first:
 * those they're in (so nobody hides a file from themselves), and never
 * `everyone` for the writers-only kinds. Empty for one who can't see the kind.
 */
export const audienceChoices = (kind: StoredDocumentKind, role: Role): FileAudience[] =>
  FILE_AUDIENCES.filter(
    (audience) =>
      fileVisibleTo({ kind, audience }, role) &&
      !(audience === "everyone" && WRITERS_ONLY_KINDS.some((k) => k === kind)),
  );

/** A group's starting audiences: for a profile document and for a file on an entry or a record. */
export type GroupFileAudiences = { documentAudience: FileAudience; entryFileAudience: FileAudience };

/**
 * The audience a new file of `kind` starts at when its adder picks none: the
 * group's starting one for its target (a profile document, or a file on an entry or a record),
 * or, when the adder may not give that one, the nearest they may: the widest
 * narrower than it (an ID card at an `everyone` start goes to writers), else the
 * narrowest wider than it (an Easy helper at a `writers` start goes to everyone).
 * None (`null`) when the adder may give none (a viewer's ID card, a non-member):
 * never an audience they aren't in.
 */
export const defaultAudienceFor = (
  kind: StoredDocumentKind,
  group: GroupFileAudiences,
  role: Role,
): FileAudience | null => {
  const onProfile = DOCUMENT_KINDS.some((k) => k === kind);
  const start = onProfile ? group.documentAudience : group.entryFileAudience;
  const choices = audienceChoices(kind, role);
  if (choices.includes(start)) return start;
  const rank = (audience: FileAudience) => FILE_AUDIENCES.indexOf(audience);
  return choices.find((audience) => rank(audience) > rank(start)) ?? choices.at(-1) ?? null;
};

/** The file types stored: photos are re-encoded to one of these, PDFs kept as they are. */
export const DOCUMENT_MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type DocumentMime = (typeof DOCUMENT_MIMES)[number];

/** The stored types that are pictures (all but PDF): only these may be marked disturbing. */
export const IMAGE_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const satisfies readonly DocumentMime[];
export type ImageMime = (typeof IMAGE_MIMES)[number];

/** Whether `mime` is a stored picture type (JPEG, PNG or WebP). */
export const isImageMime = (mime: string | null | undefined): mime is ImageMime =>
  IMAGE_MIMES.some((m) => m === mime);

/** A disturbing mark's reason, in characters, at most (at least one). */
export const DISTURBING_REASON_MAX = 200;

export { MAX_FILE_BYTES, MAX_FILE_SIZE_TEXT };
/** A group's live documents' bytes at most. */
export const GROUP_STORAGE_LIMIT = 1024 * MB;
/** The live documents' bytes one person added, across their groups, at most. */
export const PERSON_STORAGE_LIMIT = 2048 * MB;

// The file envelope (AES-256-GCM), as the device seals and the server checks it.

/** A key's length in bytes: each file's key and the group's key that wraps it (AES-256). */
export const FILE_KEY_BYTES = 32;
/** The random IV a sealed file starts with. */
export const SEAL_IV_BYTES = 12;
/** The GCM authentication tag a sealed file ends with. */
export const SEAL_TAG_BYTES = 16;
/** A sealed file's bytes beyond the plain file's. */
export const SEAL_OVERHEAD = SEAL_IV_BYTES + SEAL_TAG_BYTES;
/** The largest sealed object (a file or its preview) the store takes: the file cap plus the envelope. */
export const MAX_SEALED_BYTES = MAX_FILE_BYTES + SEAL_OVERHEAD;

/**
 * The largest picture a connected assistant gets whole; a larger one goes as
 * its preview. The host caps an answer at 4.5 MB and base64 adds a third.
 */
export const ASSISTANT_PICTURE_MAX_BYTES = 3 * MB;

/**
 * How long a `pending` document holds its bytes against the limits, and its
 * adder's repeat `begin` gets fresh links for it (minutes).
 */
export const PENDING_HOLD_MINUTES = 60;

/**
 * The most characters of a file's read text that are stored. The readers stop at a page count of
 * their own first; past either, the file is whole and its text says it is only the first part.
 */
export const DOCUMENT_TEXT_MAX = 100_000;

/**
 * The most characters of its files' read texts a group stores: every member's devices download them all. At or
 * past it a new file is kept with no text; what is stored stays.
 */
export const GROUP_TEXT_LIMIT = 5_000_000;

/**
 * Whether a group whose files' texts are `length` characters stores no more. A text is taken while there is any
 * room, so the last one may go over by its own length.
 */
export const isTextFull = (length: number) => length >= GROUP_TEXT_LIMIT;

/**
 * The text read from a file, as it is stored beside it: its pages and how many of them were read
 * (both null for a picture), and whether the text was cut at `DOCUMENT_TEXT_MAX`. The database
 * stores no NUL, so none is kept.
 */
export const fileTextZSchema = z
  .object({
    text: z
      .string()
      .transform((text) => text.replaceAll("\0", "").trim())
      .pipe(z.string().min(1).max(DOCUMENT_TEXT_MAX)),
    pages: z.number().int().positive().nullable(),
    pagesRead: z.number().int().positive().nullable(),
    cut: z.boolean(),
  })
  .refine(
    ({ pages, pagesRead }) =>
      pages === null || pagesRead === null ? pages === pagesRead : pagesRead <= pages,
    { path: ["pagesRead"] },
  );
export type FileText = z.output<typeof fileTextZSchema>;

/** The most files one `documents.previewLinks` call may name. */
export const PREVIEW_LINKS_MAX = 50;
