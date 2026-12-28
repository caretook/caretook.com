import type { ActionResult, SavedBeside } from "../core/api";
import type { SyncDb } from "../sync/index";

import { removeMedications } from "./medications.sync";
import { takeBackBeside } from "./takeBackBeside.sync";
import { undoStaysText } from "./undoStays";

/**
 * Undo of one new medication's save: it goes with its "started" entry and the tags and conditions the save put on
 * it, then the contacts, med times and tags the save made, each unless something else has used it since: `say` is
 * told which stay.
 */
export const undoNewMedication = async (
  db: SyncDb,
  groupId: string,
  { id, entry, beside }: { id: string; entry?: string; beside?: SavedBeside },
  say: (stays: string) => void,
): Promise<ActionResult> => {
  const undone = await removeMedications(db, groupId, {
    medications: [id],
    entries: entry ? [entry] : [],
    ...(beside && { links: { [id]: beside.links } }),
  });
  const stays =
    undone.ok && beside ? undoStaysText(await takeBackBeside(db, groupId, id, beside.made)) : null;
  if (stays) say(stays);
  return undone;
};
