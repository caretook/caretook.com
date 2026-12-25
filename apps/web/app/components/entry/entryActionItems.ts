import type { TimelineEntryKind } from "@caretook/data/schema";

import { canHaveNoteDocument, isSystemWrittenKind } from "@caretook/data/schema";

export type EntryAction =
  | "edit"
  | "editSeries"
  | "manageProviders"
  | "manageCaretakers"
  | "reschedule"
  | "cancel"
  | "uncancel"
  | "delete"
  | "readAs"
  | "prepare"
  | "remind"
  | "print"
  | "copyLink";

/**
 * The entry ⋯ menu's items, in order, wherever it shows (rows, cards,
 * Upcoming and the entry page): Edit for symptoms, vitals and doses when
 * there's an edit sheet to open; Cancel for an event (Undo cancel once it's
 * cancelled) when the caller can cancel; then Delete. Notes and events are
 * edited on their own page, and a medication change is written with its
 * medication (deleting one is a correction), so they never get Edit.
 * Reschedule comes before Cancel for an event the caller can reschedule (one
 * already rescheduled to another isn't offered: follow its link instead).
 * Manage contacts, then Manage people (each its own sheet; the entry
 * page's, for a note or event the caller can change the people of), come
 * after Edit, then
 * Read as… (a note's, on its page: its words read for medicines, contacts or lab results) and
 * Prepare (visit prep) for an upcoming event the caller can
 * prepare, Remind me (the member's own reminder for this one; any role)
 * before Print for an upcoming event, and Print before Delete for every note and event the caller can
 * print, viewers included: with `canDelete` false (a viewer) Print is the
 * only item. A visit of a repeating series (`canEditSeries`) gets Edit
 * first, for notes and events too: it asks Only this visit or This and
 * later visits. Manage tags isn't an action here: `EntryActions` puts
 * `useManageTags`' item right after Edit (first with no Edit). Copy link (the entry's link, `canCopyLink`) comes before
 * Delete for every kind and role: copying a link isn't a write, so a viewer
 * whose menu would be empty gets one with Copy link alone.
 */
export function entryActionItems(
  kind: TimelineEntryKind,
  {
    canEdit,
    canCancel = false,
    cancelled = false,
    canReschedule = false,
    canManageProviders = false,
    canManageCaretakers = false,
    canReadAs = false,
    canPrepare = false,
    canRemind = false,
    canPrint = false,
    canDelete = true,
    canEditSeries = false,
    canCopyLink = false,
  }: {
    canEdit: boolean;
    canCancel?: boolean;
    cancelled?: boolean;
    canReschedule?: boolean;
    canManageProviders?: boolean;
    canManageCaretakers?: boolean;
    canReadAs?: boolean;
    canPrepare?: boolean;
    canRemind?: boolean;
    canPrint?: boolean;
    canDelete?: boolean;
    canEditSeries?: boolean;
    canCopyLink?: boolean;
  },
): EntryAction[] {
  const items: EntryAction[] = [];
  if (canEditSeries && canHaveNoteDocument(kind)) items.push("editSeries");
  if (canEdit && !canHaveNoteDocument(kind) && !isSystemWrittenKind(kind)) items.push("edit");
  if (canManageProviders && canHaveNoteDocument(kind)) items.push("manageProviders");
  if (canManageCaretakers && canHaveNoteDocument(kind)) items.push("manageCaretakers");
  if (canReadAs && kind === "note") items.push("readAs");
  if (canPrepare && kind === "event") items.push("prepare");
  if (canReschedule && kind === "event") items.push("reschedule");
  if (canCancel && kind === "event") items.push(cancelled ? "uncancel" : "cancel");
  if (canRemind && kind === "event") items.push("remind");
  if (canPrint && canHaveNoteDocument(kind)) items.push("print");
  if (canCopyLink) items.push("copyLink");
  if (canDelete) items.push("delete");
  return items;
}
