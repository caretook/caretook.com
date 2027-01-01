// An Undo of a save that made a stay, a visit, a to-do, a condition, a dose or a paper deletes it only while nobody has
// changed or used it since. The device judges by what it has synced; this flag on the delete's upload has the server judge again.

/** The upload's flag on such a delete (`recordUndoAddMetadata` names what is the save's own). */
export const RECORD_UNDO_ADD_METADATA = "record:undoAdd";

/** The most rows one flag names; one past it counts as a use, and the record stays. */
export const RECORD_UNDO_ADD_OWN_MAX = 100;

/**
 * The flag, naming the rows beside the record that are the same save's (`own`): an entry's links, its tags and its
 * files, which are no use of it and go with it on the server, or the other of a stay's two care periods, which go or stay together.
 */
export const recordUndoAddMetadata = (own: readonly string[] = []) =>
  own.length
    ? `${RECORD_UNDO_ADD_METADATA}:${own.slice(0, RECORD_UNDO_ADD_OWN_MAX).join(",")}`
    : RECORD_UNDO_ADD_METADATA;

/** Reads that flag: null when `metadata` isn't one, else the rows it names. */
export const recordUndoAddOf = (metadata: string | null | undefined): { own: string[] } | null => {
  if (metadata === RECORD_UNDO_ADD_METADATA) return { own: [] };
  const named = `${RECORD_UNDO_ADD_METADATA}:`;
  return metadata?.startsWith(named)
    ? { own: metadata.slice(named.length).split(",").slice(0, RECORD_UNDO_ADD_OWN_MAX) }
    : null;
};

/**
 * What else names a record, by table, as `table.column`: with a live row in any of these it has been used since its
 * save. The device's copy of what the server judges by (`FOREIGN_KEY_USES`; a test holds the two together).
 */
export const RECORD_USES = {
  care_period: ["note_document.care_period_id", "recipient_document.care_period_id"],
  recipient_condition: ["condition_manager.condition_id", "medication_condition.condition_id"],
  timeline_entry: [
    "note_document.entry_id",
    "record_tag.entry_id",
    "recipient_document.entry_id",
    "timeline_entry.rescheduled_to",
    "timeline_entry_event.entry_id",
    "timeline_entry_event.event_id",
    "timeline_entry_medication.entry_id",
    "timeline_entry_member.entry_id",
    "timeline_entry_need.entry_id",
    "timeline_entry_provider.entry_id",
    "timeline_entry_todo.entry_id",
  ],
  // Deleting a to-do deletes its steps.
  todo: [
    "note_document.todo_id",
    "recipient_document.todo_id",
    "record_tag.todo_id",
    "timeline_entry_todo.todo_id",
    "todo.parent_id",
  ],
} as const;
