// Shared by web + native. `timeline/:entryId/files/:documentId`: one file of a
// symptom, vital or dose in a sheet over the timeline: the note's file sheet under another
// path, closing back to the edit sheet it was opened from, else to the timeline.
export { clientAction, clientLoader, default, shouldRevalidate } from "../../../entry/files/view/route";
