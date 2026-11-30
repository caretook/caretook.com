import type { EmergencyRef, OutsideContact } from "@caretook/data/schema";
import type { EmergencyMemberRow, EmergencySave } from "./emergencyList";

import { emergencyOrder, emergencyRefKey } from "@caretook/data/schema";

// The emergency list's order, without its words: what the local tables load.

/** Who is on the list, first to call first. */
export const emergencyRefs = (
  members: readonly EmergencyMemberRow[],
  outside: readonly OutsideContact[],
): EmergencyRef[] =>
  emergencyOrder(
    members.map((m) => ({ userId: m.user_id, emergencyRank: m.emergency_rank })),
    outside,
  );

/**
 * Whether the device has the saved list (after an online save): the same
 * order, the same outside contacts, the same primary contact.
 */
export const emergencyMatches = (
  members: readonly EmergencyMemberRow[],
  outside: readonly OutsideContact[],
  saved: EmergencySave,
) => {
  const order = emergencyRefs(members, outside).map(emergencyRefKey);
  const want = saved.order.map(emergencyRefKey);
  const primary = members.find((m) => !!m.is_primary_contact)?.user_id ?? null;
  const outsideKey = (cs: readonly { id: string; name: string; phone: string }[]) =>
    JSON.stringify(cs.map((c) => [c.id, c.name.trim(), c.phone.trim()]).sort());
  return (
    JSON.stringify(order) === JSON.stringify(want) &&
    primary === saved.primaryUserId &&
    outsideKey(outside) === outsideKey(saved.outside)
  );
};
