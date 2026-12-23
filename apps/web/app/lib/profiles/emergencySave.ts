import type { EmergencyListInput, EmergencyRef } from "@caretook/data/schema";
import type { SyncDb } from "../sync/index";
import type { StoredEmergencyList } from "./emergencyMatches";

import { emergencyRefKey } from "@caretook/data/schema";
import { rpc } from "../core/rpc";
import { loadStoredEmergencyList, waitForEmergencyList } from "./emergencyContacts.sync";

// The one online save of the emergency list, whole: the sheet's, and a
// contact's page's Add to and Remove from emergency contacts. It names the
// user the screen was shown to (`forUser`) and throws when refused.

/**
 * Save the list, then wait for it to sync back. A primary contact left out
 * (undefined) stays as they are. Returns the list as the server has it.
 */
export const saveEmergencyList = async (
  db: SyncDb,
  { groupId, forUser }: { groupId: string; forUser: string },
  list: EmergencyListInput,
): Promise<StoredEmergencyList> => {
  const saved = await rpc.careGroup.saveEmergencyList({ groupId, ...list }, { context: { forUser } });
  await waitForEmergencyList(db, groupId, saved);
  return saved;
};

/**
 * Put someone last on the list, or take them off it, as this device has it
 * now. Returns the Undo, which asks the list as it is then: only their place
 * is put back, so what someone else changed since stays.
 */
export const setOnEmergencyList = async (
  db: SyncDb,
  who: { groupId: string; forUser: string },
  person: EmergencyRef,
  isOn: boolean,
): Promise<() => Promise<unknown>> => {
  const key = emergencyRefKey(person);
  const without = (refs: readonly EmergencyRef[]) => refs.filter((ref) => emergencyRefKey(ref) !== key);
  const before = await loadStoredEmergencyList(db, who.groupId);
  const wasPrimary = person.kind === "member" && before.primaryUserId === person.userId;
  const place = before.contacts.findIndex((ref) => emergencyRefKey(ref) === key);
  await saveEmergencyList(db, who, {
    people: isOn ? [...without(before.contacts), person] : without(before.contacts),
    // Off the list, nobody calls them first.
    ...(!isOn && wasPrimary && { primaryUserId: null }),
  });
  return async () => {
    const now = await loadStoredEmergencyList(db, who.groupId);
    const people = without(now.contacts);
    if (place >= 0) people.splice(place, 0, person);
    return saveEmergencyList(db, who, {
      people,
      ...(!isOn && wasPrimary && !now.primaryUserId && { primaryUserId: before.primaryUserId }),
    });
  };
};
