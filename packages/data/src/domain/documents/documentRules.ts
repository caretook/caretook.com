import type { GroupRoleName } from "../../constants/roles";

import { canReadRecipient } from "../profiles/profileVisibility";

// What a care recipient's documents may be and who sees them: the kinds, the
// file types the store keeps and the size limits. Pure and client-safe:
// screens, services and the schema's checks all use it.

/** What a document is: an ID, an insurance card, a DNR or advance directive, or anything else. */
export const DOCUMENT_KINDS = ["id", "insurance", "directive", "other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** The stored kind of a file on a note or event (not one of the profile's kinds). */
export const ENTRY_FILE_KIND = "entry";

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

const MB = 1024 * 1024;

/** The largest file a document may hold, in bytes. */
export const MAX_FILE_BYTES = 20 * MB;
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
