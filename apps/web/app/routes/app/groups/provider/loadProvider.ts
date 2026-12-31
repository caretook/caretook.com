import type { SyncDb } from "~/lib/sync";
import type { ProviderRow } from "~/lib/providers/providers.sync";

import { data, replace } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { readNoteStart } from "~/lib/live-notes/notes.sync";
import { isDeletedHere } from "~/lib/providers/deleteProvider";
import { providerQuery, toProvider } from "~/lib/providers/providers.sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/**
 * The provider, their notes document and its pending updates. A provider
 * that isn't on the device, is deleted, or is in another group is a 404 with
 * no names; one just deleted here gives way to the list, for Back comes by its page. (The group route has already turned away a non-member.)
 */
export async function loadProvider(db: SyncDb, groupId: string, providerId: string) {
  const providerRows = await readRows<ProviderRow>(db, providerQuery(providerId));
  const provider = providerRows[0] ? toProvider(providerRows[0]) : null;
  if (!provider || provider.groupId !== groupId || provider.deletedAt) {
    if (provider?.groupId === groupId && isDeletedHere(providerId)) throw replace(appUrls.providers(groupId));
    throw data("Not found", { status: 404 });
  }

  const { hasDocument, initial } = await readNoteStart(db, providerId, groupId);

  return {
    provider,
    hasDocument,
    initial,
    // Starting rows for the live query (stable, so it doesn't reset each render).
    providerRows,
  };
}
