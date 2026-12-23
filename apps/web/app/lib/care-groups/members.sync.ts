import type { Computed, Filled } from "../sync/deviceRow";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, careGroupMembers, memberContactShares, users } from "../sync/schema";

import type { EmergencySave } from "../profiles/emergencyList";
import type { SharedContact } from "@caretook/data/domain";
import type { OutsideContact } from "@caretook/data/schema";
import type { MemberDetails } from "../profiles/memberDetails";

import { emergencyMatches } from "../profiles/emergencyMatches";
import { memberShare } from "../profiles/memberContact";
import { memberDetails, sameDetails } from "../profiles/memberDetails";
import { toRecipientDetails } from "../profiles/recipientDetails";
import { loadRecipientDetailsRows } from "../profiles/recipientDetails.sync";
import { readRows } from "../timeline/timeline.sync";

const POLL_MS = 150;

/**
 * Wait until `userId`'s membership of `groupId` has left this device (the
 * sync that follows leaving a group), for at most `ms`. Resolves to whether
 * it's gone; offline or on a slow sync it gives up and says no.
 */
export const waitForMembershipGone = async (
  db: SyncDb,
  { groupId, userId }: { groupId: string; userId: string },
  ms = 10_000,
): Promise<boolean> => {
  const query = {
    sql: `SELECT 1 AS here FROM care_group_member WHERE group_id = ? AND user_id = ? LIMIT 1`,
    params: [groupId, userId],
  };
  const end = Date.now() + ms;
  for (;;) {
    if ((await readRows<Computed<{ here: number }>>(db, query)).length === 0) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};

/**
 * Wait until `userId`'s membership of `groupId` has reached this device (the
 * sync after accepting an invite), for at most `ms`. Resolves to whether it
 * arrived; on a slow sync it gives up and says no.
 */
export const waitForMembership = async (
  db: SyncDb,
  { groupId, userId }: { groupId: string; userId: string },
  ms = 10_000,
): Promise<boolean> => {
  const query = {
    sql: `SELECT 1 AS here FROM care_group_member WHERE group_id = ? AND user_id = ? LIMIT 1`,
    params: [groupId, userId],
  };
  const end = Date.now() + ms;
  for (;;) {
    if ((await readRows<Computed<{ here: number }>>(db, query)).length > 0) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};

/** A member with who invited them and when they joined (the Members page). */
export type MemberDetailRow = Filled<
  DeviceRow<
    typeof careGroupMembers,
    | "user_id"
    | "role"
    /** When the membership was made; null until the row's new columns have synced. */
    | "created_at"
    | "invited_by"
    /** How they're related to the recipient, and the group's own contact details for them (`contact_phones` is JSON text). */
    | "relationship"
    | "contact_phones"
    | "contact_email"
    | "contact_address"
    /** The emergency list: their place (null: not on it), whether they're the primary contact (1 or 0), and when they fell off it for want of a phone. */
    | "emergency_rank"
    | "is_primary_contact"
    | "emergency_dropped_at"
  >,
  "user_id"
> &
  DeviceRow<typeof users, "name" | "image"> & {
    /** The inviter's name, while they're still a co-member (their profile syncs only then). */
    invited_by_name: DeviceRow<typeof users>["name"];
    /** Their contact details as the group sees them (`member_contact_share`; `phones` is JSON text); null for none. */
    share_phones: DeviceRow<typeof memberContactShares>["phones"];
    share_email: DeviceRow<typeof memberContactShares>["email"];
    share_address: DeviceRow<typeof memberContactShares>["address"];
    /** The saved contacts linked to them, as JSON (`linkedContacts`). */
    contacts: string;
  };

/** The live contacts linked to the member `m`, in the order they were saved, as JSON (`linkedContacts`). */
const linkedContactsColumn = `(SELECT json_group_array(json_object('id', c.id, 'name', c.name, 'type', c.type,
            'specialty', c.specialty, 'phones', c.phones, 'email', c.email, 'address', c.address, 'emergencyRank', c.emergency_rank))
          FROM (SELECT * FROM provider p WHERE p.group_id = m.group_id AND p.member_user_id = m.user_id
                AND p.deleted_at IS NULL ORDER BY p.created_at, p.id) c) AS contacts`;

export const memberDetailsQuery = (groupId: string) => ({
  sql: `SELECT m.user_id, m.role, u.name, u.image, m.created_at, m.invited_by, i.name AS invited_by_name,
          m.relationship, m.contact_phones, m.contact_email, m.contact_address, m.emergency_rank, m.is_primary_contact, m.emergency_dropped_at,
          s.phones AS share_phones, s.email AS share_email, s.address AS share_address,
          ${linkedContactsColumn}
        FROM care_group_member m
        LEFT JOIN "user" u ON u.id = m.user_id
        LEFT JOIN "user" i ON i.id = m.invited_by
        LEFT JOIN member_contact_share s ON s.group_id = m.group_id AND s.user_id = m.user_id
        WHERE m.group_id = ?`,
  params: [groupId],
});

/** The group's members with their emergency and share columns, as a loader reads them. */
export const loadMemberDetailRows = (db: SyncDb, groupId: string) =>
  readRows<MemberDetailRow>(db, memberDetailsQuery(groupId));

/** What saving a member's details answers: the group's own, and what it sees. */
export type SavedMemberDetails = MemberDetails & { userId: string; share: SharedContact | null };

/**
 * After saving a member's details online, wait (up to `ms`) for them and what
 * the group sees to sync back, so the page shows them when the form closes.
 * False on a timeout (they show when they land).
 */
export const waitForMemberDetails = async (
  db: SyncDb,
  groupId: string,
  saved: SavedMemberDetails,
  ms = 5_000,
): Promise<boolean> => {
  const seen: SharedContact = saved.share ?? { phones: null, email: null, address: null };
  const end = Date.now() + ms;
  for (;;) {
    const row = (await loadMemberDetailRows(db, groupId)).find((m) => m.user_id === saved.userId);
    if (
      row &&
      sameDetails(memberDetails(row), saved) &&
      sameDetails({ ...memberShare(row), relationship: null }, { ...seen, relationship: null })
    )
      return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};

/**
 * After changing a member's role online, wait (up to `ms`) for it to sync
 * back, so the row shows it when the form closes. False on a timeout (it
 * shows when it lands).
 */
export const waitForMemberRole = async (
  db: SyncDb,
  { groupId, userId, role }: { groupId: string; userId: string; role: string },
  ms = 5_000,
): Promise<boolean> => {
  const query = {
    sql: `SELECT 1 AS here FROM care_group_member WHERE group_id = ? AND user_id = ? AND role = ? LIMIT 1`,
    params: [groupId, userId, role],
  };
  const end = Date.now() + ms;
  for (;;) {
    if ((await readRows<Computed<{ here: number }>>(db, query)).length > 0) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};

/**
 * After saving the emergency list online, wait (up to `ms`) for it to sync
 * back, so the profile shows it when the sheet closes. False on a timeout
 * (it shows when it lands).
 */
export const waitForEmergencyList = async (
  db: SyncDb,
  groupId: string,
  saved: EmergencySave,
  ms = 5_000,
): Promise<boolean> => {
  const end = Date.now() + ms;
  for (;;) {
    const members = await loadMemberDetailRows(db, groupId);
    const [row] = await loadRecipientDetailsRows(db, groupId);
    const outside: OutsideContact[] = toRecipientDetails(row).outsideContacts;
    if (emergencyMatches(members, outside, saved)) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};
