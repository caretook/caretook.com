import type { EmergencyRef, ProviderPhone } from "@caretook/data/schema";
import type { EmergencyMemberRow } from "./emergencyList";

import { emergencyOrder, emergencyRefKey } from "@caretook/data/schema";

// The emergency list's order, without its words: what the local tables load.

/** A saved person with a place on the list, as this device has them (`toEmergencyContacts`): never a deleted one. */
export type EmergencyContact = {
  id: string;
  name: string;
  type: string;
  specialty: string | null;
  phones: ProviderPhone[];
  emergencyRank: number;
  /** The account they name, whether or not it's a member of the group now. */
  memberUserId: string | null;
};

/** What the order needs of a member. */
export type RankedMemberRow = Pick<EmergencyMemberRow, "user_id" | "emergency_rank">;

/** Who is on the list, first to call first: a saved person linked to a member is there as the member, once. */
export const emergencyRefs = (
  members: readonly RankedMemberRow[],
  contacts: readonly EmergencyContact[],
): EmergencyRef[] =>
  emergencyOrder(
    members.map((m) => ({ userId: m.user_id, emergencyRank: m.emergency_rank })),
    contacts.map((c) => ({ ...c, deletedAt: null })),
  );

/** The list as the server has it saved, and as this device does. */
export type StoredEmergencyList = { contacts: EmergencyRef[]; primaryUserId: string | null };

/** The list as this device has it: the order, and the primary contact, on it or not. */
export const storedEmergencyList = (
  members: readonly (RankedMemberRow & Pick<EmergencyMemberRow, "is_primary_contact">)[],
  contacts: readonly EmergencyContact[],
): StoredEmergencyList => ({
  contacts: emergencyRefs(members, contacts),
  primaryUserId: members.find((m) => !!m.is_primary_contact)?.user_id ?? null,
});

/** Whether the device has the saved list (after an online save): the same order, the same primary contact. */
export const emergencyMatches = (device: StoredEmergencyList, saved: StoredEmergencyList) =>
  device.primaryUserId === saved.primaryUserId &&
  JSON.stringify(device.contacts.map(emergencyRefKey)) ===
    JSON.stringify(saved.contacts.map(emergencyRefKey));
