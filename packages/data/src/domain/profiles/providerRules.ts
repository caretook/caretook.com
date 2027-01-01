/**
 * The upload's flag on an Undo of saving a new person with what they were
 * given (the device's `_metadata` on that delete): a person someone has
 * changed, or given anything, since they were saved stays. The device can't
 * know: it may not have synced that yet.
 */
export const PROVIDER_UNDO_ADD_METADATA = "provider:undoAdd";

/**
 * The same flag for an Undo of adding several contacts at once, with the
 * places they are at (`providerUndoAddManyMetadata` names the link).
 */
export const PROVIDER_UNDO_ADD_MANY_METADATA = "provider:undoAddMany";

/**
 * The flag on the delete of a contact added with a place, naming that link
 * (`providerPlaceId`): it is the add's own, and any other place is a change
 * since. One link at most: a scanned contact is at one place, and an upload's
 * flag holds no more.
 */
export const providerUndoAddManyMetadata = (link?: string) =>
  link ? `${PROVIDER_UNDO_ADD_MANY_METADATA}:${link}` : PROVIDER_UNDO_ADD_MANY_METADATA;

/** Reads that flag: null when `metadata` isn't one, else the link it names as the add's own, or none. */
export const undoAddManyOf = (metadata: string | null | undefined): { link: string | null } | null => {
  if (metadata === PROVIDER_UNDO_ADD_MANY_METADATA) return { link: null };
  const named = `${PROVIDER_UNDO_ADD_MANY_METADATA}:`;
  return metadata?.startsWith(named) ? { link: metadata.slice(named.length) } : null;
};

/**
 * The upload's flag on bringing back a member's own contact (`memberContactId`)
 * that was deleted while they were away from the group, whoever deleted it.
 */
export const MEMBER_CONTACT_METADATA = "provider:memberContact";
