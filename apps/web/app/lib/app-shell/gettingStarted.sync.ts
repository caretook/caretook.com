import type { GroupSetupFacts } from "./groupSetup";
import type { SyncDb } from "../sync";
import type { Computed } from "../sync/deviceRow";
import type { careGroupMembers, DeviceRow } from "../sync/schema";

import { SYSTEM_WRITTEN_KINDS } from "@caretook/data/schema";
import { useMemo } from "react";
import { useLiveQuery } from "../sync";
import { fromLocalTimestamp } from "../timeline/timeline.sync";

// The setup facts (the setup pages', the nudges' and the welcome's),
// from the device's synced copy, so steps tick themselves off offline and
// when another member does the work: live for screens (`useSetupFacts`),
// once for loaders (`readSetupFacts`).

type FactsRow = Computed<{
  joined_at: DeviceRow<typeof careGroupMembers>["created_at"];
  allergy_or_condition: number;
  medication: number;
  entry: number;
  provider: number;
  care_period: number;
  earliest_member_id: DeviceRow<typeof careGroupMembers>["user_id"];
  others: number;
  has_contact: number;
  own_entry: number;
}>;

/** The system-written kinds' parameters, after the group and user (?1, ?2). */
const KIND_MARKS = SYSTEM_WRITTEN_KINDS.map((_, i) => `?${i + 3}`).join(", ");

const FACTS_SQL = `
  SELECT
    (SELECT created_at FROM care_group_member WHERE group_id = ?1 AND user_id = ?2) AS joined_at,
    (
      EXISTS (SELECT 1 FROM recipient_allergy WHERE group_id = ?1 AND deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM recipient_condition WHERE group_id = ?1 AND deleted_at IS NULL)
      OR EXISTS (
        SELECT 1 FROM care_recipient WHERE group_id = ?1
        AND (no_known_allergies_at IS NOT NULL OR no_known_conditions_at IS NOT NULL)
      )
    ) AS allergy_or_condition,
    EXISTS (SELECT 1 FROM medication WHERE group_id = ?1 AND deleted_at IS NULL) AS medication,
    EXISTS (
      SELECT 1 FROM timeline_entry
      WHERE group_id = ?1 AND deleted_at IS NULL AND kind NOT IN (${KIND_MARKS})
    ) AS entry,
    EXISTS (SELECT 1 FROM provider WHERE group_id = ?1 AND deleted_at IS NULL) AS provider,
    EXISTS (SELECT 1 FROM care_period WHERE group_id = ?1 AND deleted_at IS NULL) AS care_period,
    (
      SELECT user_id FROM care_group_member WHERE group_id = ?1
      ORDER BY created_at, id LIMIT 1
    ) AS earliest_member_id,
    EXISTS (SELECT 1 FROM care_group_member WHERE group_id = ?1 AND user_id <> ?2) AS others,
    EXISTS (
      SELECT 1 FROM care_group_member WHERE group_id = ?1 AND user_id = ?2
      AND (
        TRIM(COALESCE(relationship, '')) <> ''
        OR CASE WHEN json_valid(shared_fields) THEN json_array_length(shared_fields) > 0 ELSE 0 END
      )
    ) AS has_contact,
    EXISTS (
      SELECT 1 FROM timeline_entry
      WHERE group_id = ?1 AND created_by = ?2 AND deleted_at IS NULL AND kind NOT IN (${KIND_MARKS})
    ) AS own_entry`;

export type SetupFactsResult = {
  /** When you joined (the welcome's window). */
  joinedAt: string | null;
  facts: Readonly<{
    /** An entry someone logged (not one written automatically with a medication or condition). */
    hasEntry: boolean;
    /** Someone else is in the group, whatever their role (a pending invite isn't). */
    hasOtherMember: boolean;
    /** You've given your relationship in this group, or share a contact detail with it. */
    hasContact: boolean;
    /** An entry you logged (the same kinds as `hasEntry`). */
    hasOwnEntry: boolean;
  }>;
  /** The setup pages' (`groupSetup.ts`). */
  setup: GroupSetupFacts;
};

const toResult = (row: FactsRow): SetupFactsResult => ({
  joinedAt: row.joined_at ? fromLocalTimestamp(row.joined_at) : null,
  facts: {
    hasEntry: !!row.entry,
    hasOtherMember: !!row.others,
    hasContact: !!row.has_contact,
    hasOwnEntry: !!row.own_entry,
  },
  setup: {
    hasProvider: !!row.provider,
    hasProfileBasics: !!row.allergy_or_condition,
    hasMedication: !!row.medication,
    hasCarePeriod: !!row.care_period,
    earliestMemberId: row.earliest_member_id,
  },
});

const factsParams = (groupId: string, userId: string) => [groupId, userId, ...SYSTEM_WRITTEN_KINDS];

/** When you joined and what the group has set up; null until the device has answered. */
export const useSetupFacts = (groupId: string, userId: string): SetupFactsResult | null => {
  // `unknown` stands until the query reports: one array per group and person, so another group's facts never stay up.
  const { params, unknown } = useMemo(
    () => ({ params: factsParams(groupId, userId), unknown: [] as FactsRow[] }),
    [groupId, userId],
  );
  const [row] = useLiveQuery<FactsRow>(FACTS_SQL, params, unknown);
  return useMemo(() => (row ? toResult(row) : null), [row]);
};

/** The same, read once (a loader's). */
export const readSetupFacts = async (
  db: SyncDb,
  groupId: string,
  userId: string,
): Promise<SetupFactsResult> => {
  const [row] = await db.powersync.getAll<FactsRow>(FACTS_SQL, factsParams(groupId, userId));
  if (!row) throw new Error("The setup facts query returned no row");
  return toResult(row);
};
