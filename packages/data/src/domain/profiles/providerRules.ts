/**
 * The upload's flag on an Undo of saving a new person with what they were
 * given (the device's `_metadata` on that delete): a person someone has
 * changed, or given anything, since they were saved stays. The device can't
 * know: it may not have synced that yet.
 */
export const PROVIDER_UNDO_ADD_METADATA = "provider:undoAdd";

/**
 * The same flag for an Undo of adding several contacts at once, with the
 * places they are at: the places the member who added a person gave them
 * count as part of the add, not as a change since.
 */
export const PROVIDER_UNDO_ADD_MANY_METADATA = "provider:undoAddMany";

/**
 * The upload's flag on bringing back a member's own contact (`memberContactId`)
 * that was deleted while they were away from the group, whoever deleted it.
 */
export const MEMBER_CONTACT_METADATA = "provider:memberContact";
