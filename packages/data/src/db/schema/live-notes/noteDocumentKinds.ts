// The `@caretook/data/noteDocumentKinds` entry: which entry kinds have a live
// document. No Yjs here (nor anything that loads it), so the web app's frame
// can import the list without the schema index (noteDocument.ts re-exports it).
import type { TimelineEntryKind } from "../timeline/timelineEntry";

// Only notes, events and lab results have one among entries.
export const NOTE_DOCUMENT_KINDS = [
  "note",
  "event",
  "labResults",
] as const satisfies readonly TimelineEntryKind[];
export type NoteDocumentKind = (typeof NOTE_DOCUMENT_KINDS)[number];
export const canHaveNoteDocument = (kind: string): kind is NoteDocumentKind =>
  (NOTE_DOCUMENT_KINDS as readonly string[]).includes(kind);
