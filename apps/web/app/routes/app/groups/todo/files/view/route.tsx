// Shared by web + native. `todos/:todoId/files/:documentId`: one file of a
// todo, in the entry's file sheet under another path, closing back to the todo's page.
export { clientAction, clientLoader, default, shouldRevalidate } from "../../../entry/files/view/route";
