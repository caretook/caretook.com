import type { ActionResult } from "~/lib/core/api";
import type { SyncDb } from "~/lib/sync";
import type { MadeRows } from "~/lib/timeline/entryPerson.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { toast, holdSheets } from "~/components/ui";
import { textOf } from "~/lib/i18n/text";

/**
 * Says that a new person was saved and put on entries, with an Undo of both
 * halves (`undoEntryPerson`), whose answer is `report`'s.
 */
export const newPersonToast = (
  db: SyncDb,
  person: { id: string; name: string },
  made: MadeRows,
  report: (res: ActionResult) => void,
) => {
  const undo = async () => {
    try {
      const { undoEntryPerson } = await import("~/lib/timeline/entryPerson.sync");
      report(await undoEntryPerson(db, person, made));
    } catch (e) {
      console.error("Couldn't undo adding the person", e);
      report({ ok: false, error: textOf(entryMembersText)("claim.failed"), issues: [] });
    }
  };
  toast({
    message: textOf(entryMembersText)("assign.saved", { name: person.name }),
    undo: () => void holdSheets(undo()),
    data: { "data-person-saved": person.id },
  });
};
