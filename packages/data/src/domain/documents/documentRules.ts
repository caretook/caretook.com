import type { GroupRoleName } from "../../constants/roles";
import type { TimelineEntryKind } from "../../db/schema/timeline/timelineEntry";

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
 * How long a removed file, or a deleted entry's file, is kept before the purge
 * deletes it for good: until then it can be restored.
 */
export const PURGE_AFTER_MS = 30 * DAY_MS;

/** Whether a file removed at `deletedAt` (ISO 8601) can still be restored at `now`. */
export const isRestorable = (deletedAt: string, now: number = Date.now()) =>
  now - Date.parse(deletedAt) < PURGE_AFTER_MS;

/**
 * The timeline entries files go on. Apart from the kinds with live text
 * (`NOTE_DOCUMENT_KINDS`): a symptom takes files but has no live document.
 */
export const ENTRY_FILE_KINDS = [
  "note",
  "event",
  "labResults",
  "symptom",
] as const satisfies readonly TimelineEntryKind[];

/** Whether an entry of `kind` may have files. */
export const canHaveFiles = (kind: string): kind is (typeof ENTRY_FILE_KINDS)[number] =>
  ENTRY_FILE_KINDS.some((k) => k === kind);

/** Every kind a stored document has: the profile's kinds and an entry's file. */
export const STORED_DOCUMENT_KINDS = [...DOCUMENT_KINDS, ENTRY_FILE_KIND] as const;
export type StoredDocumentKind = (typeof STORED_DOCUMENT_KINDS)[number];

/** The kinds only those who read the recipient's details see (as insurance on the profile). */
export const WRITERS_ONLY_KINDS = ["id", "insurance"] as const satisfies readonly DocumentKind[];

type Role = GroupRoleName | null | undefined;

/**
 * Whether a member with `role` sees documents of `kind`: every kind for those
 * who read the recipient's details, else all but the writers-only kinds. An
 * entry's files are every member's. Non-members see none.
 */
export const documentVisibleTo = (kind: StoredDocumentKind, role: Role) => {
  if (!role) return false;
  if (kind === ENTRY_FILE_KIND) return true;
  if (canReadRecipient(role, "details")) return true;
  return !WRITERS_ONLY_KINDS.some((k) => k === kind);
};

/**
 * Who among a group's members a file is for, widest first: every member,
 * writers and above, or admins and above. Each file has one; the group keeps a
 * starting one for profile documents and one for an entry's files.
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

/** A group's starting audiences: for a profile document and for an entry's file. */
export type GroupFileAudiences = { documentAudience: FileAudience; entryFileAudience: FileAudience };

/**
 * The audience a new file of `kind` starts at when its adder picks none: the
 * group's starting one for its target (an entry's file or a profile document),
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
  const start = kind === ENTRY_FILE_KIND ? group.entryFileAudience : group.documentAudience;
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
 * How long a `pending` document holds its bytes against the limits, and its
 * adder's repeat `begin` gets fresh links for it (minutes).
 */
export const PENDING_HOLD_MINUTES = 60;
