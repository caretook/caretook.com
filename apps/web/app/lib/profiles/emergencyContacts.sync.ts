import type { EmergencyRef } from "@caretook/data/schema";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, careGroupMembers, providers } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";
import type { EmergencyContact, StoredEmergencyList } from "./emergencyMatches";

import { parseProviderPhones } from "@caretook/data/schema";
import { useMemo } from "react";
import { loadMemberDetailRows } from "../care-groups/members.sync";
import { useLiveQuery } from "../sync/index";
import { readRows } from "../timeline/timeline.sync";
import { emergencyMatches, emergencyRefs, storedEmergencyList } from "./emergencyMatches";

// The group's saved people with a place on the emergency list, on this
// device, every role's. The members' places are on their memberships
// (`memberDetailsQuery`); `emergencyRefs` makes one order of both. Read-only:
// the list is saved online, whole (`emergencySave.ts`).

export type EmergencyContactRow = DeviceRow<
  typeof providers,
  "id" | "name" | "type" | "specialty" | "phones" | "emergency_rank" | "member_user_id"
>;

export const emergencyContactsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, name, type, specialty, phones, emergency_rank, member_user_id FROM provider
        WHERE group_id = ? AND deleted_at IS NULL AND emergency_rank IS NOT NULL ORDER BY emergency_rank, id`,
  params: [groupId],
});

export const loadEmergencyContactRows = (db: SyncDb, groupId: string) =>
  readRows<EmergencyContactRow>(db, emergencyContactsQuery(groupId));

export const toEmergencyContacts = (rows: readonly EmergencyContactRow[]): EmergencyContact[] =>
  rows.flatMap((row) =>
    row.name && row.emergency_rank != null
      ? [
          {
            id: row.id,
            name: row.name,
            type: row.type ?? "",
            specialty: row.specialty,
            phones: parseProviderPhones(row.phones),
            emergencyRank: row.emergency_rank,
            memberUserId: row.member_user_id,
          },
        ]
      : [],
  );

/** The saved people on the list, live. */
export function useEmergencyContacts(groupId: string, initial: EmergencyContactRow[]): EmergencyContact[] {
  const query = useMemo(() => emergencyContactsQuery(groupId), [groupId]);
  const rows = useLiveQuery<EmergencyContactRow>(query.sql, query.params, initial);
  return useMemo(() => toEmergencyContacts(rows), [rows]);
}

type MemberRankRow = DeviceRow<typeof careGroupMembers, "user_id" | "emergency_rank">;
const NO_MEMBERS: MemberRankRow[] = [];
const NO_CONTACTS: EmergencyContactRow[] = [];

/** Who is on the group's list, first to call first, live: for a screen that shows only a place on it. */
export function useEmergencyRefs(groupId: string): EmergencyRef[] {
  const members = useLiveQuery<MemberRankRow>(
    `SELECT user_id, emergency_rank FROM care_group_member WHERE group_id = ? ORDER BY user_id`,
    useMemo(() => [groupId], [groupId]),
    NO_MEMBERS,
  );
  const contacts = useEmergencyContacts(groupId, NO_CONTACTS);
  return useMemo(
    () =>
      emergencyRefs(
        members.flatMap((m) => (m.user_id ? [{ ...m, user_id: m.user_id }] : [])),
        contacts,
      ),
    [members, contacts],
  );
}

/** The list as this device has it. */
export const loadStoredEmergencyList = async (db: SyncDb, groupId: string): Promise<StoredEmergencyList> => {
  const [members, rows] = await Promise.all([
    loadMemberDetailRows(db, groupId),
    loadEmergencyContactRows(db, groupId),
  ]);
  return storedEmergencyList(members, toEmergencyContacts(rows));
};

const POLL_MS = 150;

/**
 * After saving the emergency list online, wait (up to `ms`) for it to sync
 * back, so the screen shows it when the sheet closes. False on a timeout
 * (it shows when it lands).
 */
export const waitForEmergencyList = async (
  db: SyncDb,
  groupId: string,
  saved: StoredEmergencyList,
  ms = 5_000,
): Promise<boolean> => {
  const end = Date.now() + ms;
  for (;;) {
    if (emergencyMatches(await loadStoredEmergencyList(db, groupId), saved)) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};
