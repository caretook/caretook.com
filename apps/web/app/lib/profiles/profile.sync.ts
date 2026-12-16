import type { SyncDb } from "../sync/index";
import type { careRecipients, DeviceRow } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { useMemo } from "react";
import { useLiveQuery } from "../sync/index";
import { readRows } from "../timeline/timeline.sync";

// The care recipient's profile as every member's device has it (profiles):
// the name, birthday and time zone, the medical basics and the note for
// helpers, the daily routine, likes and dislikes, from the synced `care_recipient` row. Read-only here: profile
// writes are online only, through `careGroup.updateRecipient`.

export type RecipientProfileRow = DeviceRow<
  typeof careRecipients,
  | "id"
  | "group_id"
  | "name"
  | "preferred_name"
  | "date_of_birth"
  | "time_zone"
  | "code_status"
  | "blood_type"
  | "primary_language"
  | "pronouns"
  | "notes"
  | "routine_meals"
  | "routine_mobility"
  | "routine_sleep"
  | "likes"
  | "dislikes"
  | "place"
>;

export type RecipientProfile = {
  id: string;
  groupId: string;
  name: string;
  preferredName: string | null;
  /** The preferred name, else the name. */
  displayName: string;
  dateOfBirth: string | null;
  timeZone: string | null;
  codeStatus: string | null;
  bloodType: string | null;
  primaryLanguage: string | null;
  pronouns: string | null;
  notes: string | null;
  routineMeals: string | null;
  routineMobility: string | null;
  routineSleep: string | null;
  likes: string | null;
  dislikes: string | null;
  /** Where they live ("Springfield, OR"). */
  place: string | null;
};

/** The group's care recipient, with everything every member reads. */
export const recipientProfileQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT id, group_id, name, preferred_name, date_of_birth, time_zone, code_status, blood_type,
    primary_language, pronouns, notes, routine_meals, routine_mobility, routine_sleep, likes, dislikes, place
    FROM care_recipient WHERE group_id = ? ORDER BY id LIMIT 1`,
  params: [groupId],
});

export const toRecipientProfile = (row: RecipientProfileRow): RecipientProfile => {
  const name = row.name ?? "";
  const preferredName = row.preferred_name || null;
  return {
    id: row.id,
    groupId: row.group_id ?? "",
    name,
    preferredName,
    displayName: preferredName || name,
    dateOfBirth: row.date_of_birth || null,
    timeZone: row.time_zone || null,
    codeStatus: row.code_status || null,
    bloodType: row.blood_type || null,
    primaryLanguage: row.primary_language || null,
    pronouns: row.pronouns || null,
    notes: row.notes || null,
    routineMeals: row.routine_meals || null,
    routineMobility: row.routine_mobility || null,
    routineSleep: row.routine_sleep || null,
    likes: row.likes || null,
    dislikes: row.dislikes || null,
    place: row.place || null,
  };
};

/** The recipient's rows as a loader reads them (the first render's, before the live query takes over). */
export const loadRecipientProfileRows = (db: SyncDb, groupId: string) =>
  readRows<RecipientProfileRow>(db, recipientProfileQuery(groupId));

/** The recipient's profile, live: another member's edit shows once it syncs. Null when the group has none. */
export function useRecipientProfile(
  groupId: string,
  initial: RecipientProfileRow[],
): RecipientProfile | null {
  const query = useMemo(() => recipientProfileQuery(groupId), [groupId]);
  const rows = useLiveQuery<RecipientProfileRow>(query.sql, query.params, initial);
  const row = rows[0];
  return useMemo(() => (row ? toRecipientProfile(row) : null), [row]);
}

/** The profile's fields a save sets, as the device's copy has them (`toRecipientProfile`). */
export type RecipientProfileFields = Partial<
  Pick<
    RecipientProfile,
    | "name"
    | "preferredName"
    | "dateOfBirth"
    | "codeStatus"
    | "bloodType"
    | "primaryLanguage"
    | "pronouns"
    | "notes"
    | "routineMeals"
    | "routineMobility"
    | "routineSleep"
    | "likes"
    | "dislikes"
    | "place"
  >
>;

const POLL_MS = 150;

/**
 * After an online save, wait (up to `ms`) for the change to sync back to the
 * device, so the page shows it when the sheet closes. True once every field
 * in `fields` matches; false on a timeout (it shows when it lands).
 */
export const waitForRecipientProfile = async (
  db: SyncDb,
  groupId: string,
  fields: RecipientProfileFields,
  ms = 5_000,
): Promise<boolean> => {
  const end = Date.now() + ms;
  const matches = (profile: RecipientProfile) =>
    Object.entries(fields).every(
      ([key, value]) => profile[key as keyof RecipientProfile] === (value ?? null),
    );
  for (;;) {
    const [row] = await loadRecipientProfileRows(db, groupId);
    if (row && matches(toRecipientProfile(row))) return true;
    if (Date.now() >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
};
