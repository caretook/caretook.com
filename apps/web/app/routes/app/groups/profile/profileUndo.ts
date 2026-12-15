import type { SyncDb } from "~/lib/sync";

import { recordEdit } from "~/lib/app-shell/editUndo";
import { loadRecipientProfileRows, toRecipientProfile } from "~/lib/profiles/profile.sync";

// The Undo of a save on the recipient's online sheets (Basics, Contact,
// Insurance, Emergency contacts), through the shared `recordEdit`: "Saved:
// <her name>" (the preferred name, else the name, as the device has it after
// the save). Its Undo sends the changed fields' old values back through the
// sheet's own save, online like the save, as the user the sheet was shown
// to; a refusal or no connection fails it with the store's error. It doesn't
// wait for the change to sync back: the page shows it when it lands. Nothing
// is recorded once the user the save was made as no longer holds the device
// (`undoable`, from `editUndoGuard` before the save).

type Fields = Record<string, unknown>;

export async function recordProfileEdit<P extends Fields>({
  db,
  groupId,
  key,
  before,
  after,
  write,
  undoable,
}: {
  db: SyncDb;
  groupId: string;
  /** The saved row's table and id: saves to it join one action. */
  key: string;
  /** The fields as the device had them before the save. */
  before: Fields;
  /** What the save sent. */
  after: P;
  /** The sheet's save of the old values; it throws when refused. */
  write: (prior: Partial<P>) => Promise<unknown>;
  /** `editUndoGuard(forUser)`, taken before the save. */
  undoable: () => boolean;
}) {
  const [row] = await loadRecipientProfileRows(db, groupId);
  if (!undoable()) return;
  recordEdit<P>({
    groupId,
    name: row ? toRecipientProfile(row).displayName : "",
    key,
    before,
    after,
    write: async (prior) => {
      try {
        await write(prior);
        return { ok: true };
      } catch (e) {
        console.error("Couldn't undo a profile save", e);
        return { ok: false };
      }
    },
  });
}
