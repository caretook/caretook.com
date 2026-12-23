import type { ActionResult, Refusal } from "../core/api";
import type { SyncDb } from "../sync/index";

import { undoAddAndAssign } from "./assignees.sync";
import { createProvider, updateProvider } from "./providers.sync";

// Who works at a place, changed from the place's page: one link on or off
// their list of places, so the others they work at stay as they are, even
// one another device adds meanwhile (`placesBefore`).

/** Put someone saved at this place too. */
export const linkPersonHere = (db: SyncDb, personId: string, placeId: string) =>
  updateProvider(db, personId, { placeIds: [placeId], placesBefore: [] });

/** Take them off this place alone. */
export const unlinkPersonHere = (db: SyncDb, personId: string, placeId: string) =>
  updateProvider(db, personId, { placeIds: [], placesBefore: [placeId] });

/**
 * Save `name` as a new person who works at this place, in one write. Undo
 * takes them off it and deletes them, unless something was done with them
 * since (`undoAddAndAssign`).
 */
export const addPersonHere = async (
  db: SyncDb,
  place: { id: string; groupId: string },
  name: string,
): Promise<{ ok: true; id: string; undo: () => Promise<ActionResult> } | Refusal> => {
  const res = await createProvider(db, place.groupId, { type: "person", name, placeIds: [place.id] });
  if (!res.ok) return res;
  return {
    ...res,
    undo: () => undoAddAndAssign(db, { id: res.id, name }, () => unlinkPersonHere(db, res.id, place.id)),
  };
};
