/**
 * The upload's flag on an Undo of saving a new person with what they were
 * given (the device's `_metadata` on that delete): a person someone has
 * changed, or given anything, since they were saved stays. The device can't
 * know: it may not have synced that yet.
 */
export const PROVIDER_UNDO_ADD_METADATA = "provider:undoAdd";

/**
 * The upload's flag on bringing back a member's own contact (`memberContactId`)
 * that was deleted while they were away from the group, whoever deleted it.
 */
export const MEMBER_CONTACT_METADATA = "provider:memberContact";
