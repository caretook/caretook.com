import type { careRecipientHomeAddresses, DeviceRow } from "../sync/schema";
import type { SyncDb } from "../sync/index";
import type { LocalQuery } from "../timeline/timeline.sync";

import { homeAddress } from "@caretook/data/domain";
import { useMemo } from "react";
import { useGroup } from "../app-shell/group";
import { useLiveQuery } from "../sync/index";
import { readRows } from "../timeline/timeline.sync";

// The street address and ZIP of the recipient's home as the device has them:
// the `care_recipient_home_address` row, which the `care_group_writers` stream
// brings only to owners', admins' and caretakers' devices. A viewer's device
// never has it, and a member demoted to viewer loses it on the next sync.
// Read-only here: writes are online, through `careGroup.saveRecipientHome`.

/** The row's columns, as the query reads them. */
export type HomeAddressRow = DeviceRow<typeof careRecipientHomeAddresses, "id" | "street" | "zip">;

/** `text` is the whole address, on lines ("1428 Elm Street", "Springfield, OR 97477"); null when all of it is blank. */
export type HomeAddress = { street: string | null; zip: string | null; text: string | null };

/** The group's address row (none until someone saves one, and none on a viewer's device). */
export const homeAddressQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, street, zip
    FROM care_recipient_home_address WHERE group_id = ? ORDER BY id LIMIT 1`,
  params: [groupId],
});

/** The address rows as a loader reads them (the first render's, before the live query takes over). */
export const loadHomeAddressRows = (db: SyncDb, groupId: string) =>
  readRows<HomeAddressRow>(db, homeAddressQuery(groupId));

/**
 * The home's address, live: another writer's save shows once it syncs. With no
 * row (nothing saved, or a viewer), `text` is the City, State alone.
 */
export function useHomeAddress(groupId: string, initialRows: HomeAddressRow[]): HomeAddress {
  const home = useGroup().recipient?.home;
  const query = useMemo(() => homeAddressQuery(groupId), [groupId]);
  const rows = useLiveQuery<HomeAddressRow>(query.sql, query.params, initialRows);
  const street = rows[0]?.street || null;
  const zip = rows[0]?.zip || null;
  const city = home?.city ?? null;
  const state = home?.state ?? null;
  return useMemo(
    () => ({ street, zip, text: homeAddress({ street, city, state, zip }) }),
    [street, zip, city, state],
  );
}
