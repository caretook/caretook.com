import type { ScannedContact } from "@caretook/data/domain";
import type { RecentAction } from "../app-shell/recentActions";
import type { SyncDb } from "../sync";
import type { ProvidersWriteResult } from "./providers.sync";
import type { ContactHere } from "./scannedContacts";

import { scan } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { addScannedProviders, removeProviders } from "./providers.sync";
import { planScannedContacts } from "./scannedContacts";

/**
 * Add a scanned page's contacts (`addScannedProviders`: all or none), with the places they name, and record the
 * one action ("4 contacts added") with its Undo, which takes back every contact and every place made for them.
 * `here`: the group's contacts, for a place that is here already.
 */
export async function addScannedContacts(
  db: SyncDb,
  groupId: string,
  chosen: readonly ScannedContact[],
  here: readonly ContactHere[],
  /** The screen shows the Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void,
): Promise<ProvidersWriteResult> {
  const result = await addScannedProviders(db, groupId, planScannedContacts(chosen, here));
  if (!result.ok) return result;
  const { ids, links } = result;
  const action = recordAction({
    groupId,
    quiet: !!shown,
    label: textOf(scan)("contacts.added", { count: chosen.length }),
    toastData: { "data-contacts-scanned": String(chosen.length) },
    undo: () => removeProviders(db, { ids, links }),
  });
  shown?.(action);
  return result;
}
