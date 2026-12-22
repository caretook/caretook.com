// Shared by web + native. `medications/:medicationId/files/:documentId`: one file of a
// medication, in the entry's file sheet under another path, closing back to the medication's page.
export { clientAction, clientLoader, default, shouldRevalidate } from "../../../entry/files/view/route";
