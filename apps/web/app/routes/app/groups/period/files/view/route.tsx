// Shared by web + native. `periods/:periodId/files/:documentId`: one file of a
// care period, in the entry's file sheet under another path, closing back to the care period's page.
export { clientAction, clientLoader, default, shouldRevalidate } from "../../../entry/files/view/route";
