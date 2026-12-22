// Shared by web + native. `providers/:providerId/files/:documentId`: one file of a
// provider, in the entry's file sheet under another path, closing back to the provider's page.
export { clientAction, clientLoader, default, shouldRevalidate } from "../../../entry/files/view/route";
