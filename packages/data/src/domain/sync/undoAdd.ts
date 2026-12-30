// An Undo of a save that made a stay, a visit, a to-do or a condition deletes it only while nobody has changed or used
// it since. The device judges by what it has synced; this flag on the delete's upload has the server judge again.

/** The upload's flag on such a delete (`recordUndoAddMetadata` names what is the save's own). */
export const RECORD_UNDO_ADD_METADATA = "record:undoAdd";

/**
 * The flag, naming the one row beside the record that is the same save's: an event's link to its contact, which is no
 * use of it, or the other of a stay's two care periods, which go or stay together.
 */
export const recordUndoAddMetadata = (own?: string | null) =>
  own ? `${RECORD_UNDO_ADD_METADATA}:${own}` : RECORD_UNDO_ADD_METADATA;

/** Reads that flag: null when `metadata` isn't one, else the row it names, or none. */
export const recordUndoAddOf = (metadata: string | null | undefined): { own: string | null } | null => {
  if (metadata === RECORD_UNDO_ADD_METADATA) return { own: null };
  const named = `${RECORD_UNDO_ADD_METADATA}:`;
  return metadata?.startsWith(named) ? { own: metadata.slice(named.length) } : null;
};
