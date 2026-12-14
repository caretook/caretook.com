import type { Computed } from "../sync/deviceRow";

import { useMemo } from "react";
import { useLiveQuery } from "../sync";

// Whether you've written a note in a group yet, from the device's synced
// copy: your first one, saved from Jot, stays where you are (`staysPut`).

type OwnNoteRow = Computed<{ own_note: number }>;

const OWN_NOTE_SQL = `
  SELECT EXISTS (
    SELECT 1 FROM timeline_entry
    WHERE group_id = ?1 AND created_by = ?2 AND deleted_at IS NULL AND kind = 'note'
  ) AS own_note`;

/** Whether the group has a note of yours, live; null until the device has answered. */
export const useHasOwnNote = (groupId: string, userId: string): boolean | null => {
  // `unknown` stands until the query reports: one array per group and person, so another group's answer never stays up.
  const { params, unknown } = useMemo(
    () => ({ params: [groupId, userId], unknown: [] as OwnNoteRow[] }),
    [groupId, userId],
  );
  const [row] = useLiveQuery<OwnNoteRow>(OWN_NOTE_SQL, params, unknown);
  return row ? !!row.own_note : null;
};
