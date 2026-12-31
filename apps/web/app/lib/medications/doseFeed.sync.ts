import type { Computed } from "../sync/deviceRow";
import type { DeviceRow, timelineEntries } from "../sync/schema";
import type { LocalQuery } from "../timeline/timeline.sync";

import { toLocalTimestamp } from "../timeline/timeline.sync";

// The dose feed's device reads that more than one reader shares: the answers
// a from-given interval chain goes on from (`lastAnswersQuery`) and the
// schedule changes each day's schedule is read from (`scheduleChangesQuery`).
// What's due (`dueDoses.sync.ts`), visit prep's missed doses
// (`visitPrep.sync.ts`) and the weekly print read them from here.

/**
 * `dueDoses`' `lastAnswers`, as the server's `timelineEntryService.lastAnswers`
 * reads them: the doses (given, skipped or refused; not deleted) before
 * `before` of each interval medication from a sure answer on, together with
 * every not-deleted medication's doses from `dosesFrom` to `before`
 * (`dueFeedWindow`), whatever its status or schedule now; each dose once,
 * oldest first. The wider doses read a from-given chain as the full record
 * does once a dose came late, a medication was stopped or one left its Med
 * time.
 *
 * A sure answer: the latest dose with no other less than the interval's answer
 * gap before (`intervalAnswerGapMinutes`: the interval less its window,
 * `intervalWindowMinutes`, here in SQL). The earlier of two: its own (no other
 * dose of it) and its chain's (no other dose of any medication in the same
 * from-given interval pass; any other medication is its own chain). Both, as
 * a dose from before a medication joined the pass can look like the chain's
 * sure answer and isn't; the older doses do no harm. What a from-given chain
 * goes on from when nothing since yesterday answered it: the dose that really
 * answered it, never an extra after it.
 *
 * One in an interval pass (deleted ones too) counts, with the pass's interval,
 * the first such slot as `scheduleWithPasses` reads it. Gaps are rounded to
 * the millisecond: a difference of `julianday`s is inexact, and one of exactly
 * the gap would often read as under it.
 */
export const lastAnswersQuery = (groupId: string, before: Date, dosesFrom: Date): LocalQuery => ({
  sql: `WITH medication_timing AS (
          SELECT m.id, m.schedule, (
              SELECT p.id
              FROM json_each(m.schedule, '$.slots') s
              JOIN medication_pass p ON p.id = json_extract(s.value, '$.passId')
              WHERE p.group_id = m.group_id AND json_extract(p.timing, '$.type') = 'interval'
              ORDER BY s.key LIMIT 1
            ) AS pass_id
          FROM medication m
          WHERE m.group_id = ? AND m.deleted_at IS NULL
        ),
        interval_medication AS (
          SELECT m.id,
                 CASE WHEN json_extract(m.schedule, '$.type') = 'interval'
                      THEN json_extract(m.schedule, '$.everyMinutes')
                      ELSE json_extract(p.timing, '$.everyMinutes') END AS every_minutes,
                 CASE WHEN json_extract(m.schedule, '$.type') <> 'interval'
                       AND json_extract(p.timing, '$.from') = 'given'
                      THEN p.id ELSE m.id END AS chain_id
          FROM medication_timing m LEFT JOIN medication_pass p ON p.id = m.pass_id
        ),
        d AS (
          SELECT e.id, e.occurred_at, m.id AS interval_medication_id, m.chain_id,
                 (m.every_minutes - MIN(120, m.every_minutes / 2)) * 60000 AS gap_ms,
                 LAG(e.occurred_at) OVER (PARTITION BY m.id ORDER BY e.occurred_at, e.id) AS own_previous_at,
                 LAG(e.occurred_at) OVER (PARTITION BY m.chain_id ORDER BY e.occurred_at, e.id) AS chain_previous_at
          FROM timeline_entry e
          JOIN interval_medication m ON m.id = json_extract(e.details, '$.medicationId')
          WHERE e.group_id = ? AND e.kind = 'dose' AND e.deleted_at IS NULL AND e.occurred_at < ?
            AND m.every_minutes IS NOT NULL
        ),
        own_runs AS (
          SELECT interval_medication_id, MAX(occurred_at) AS run_from FROM d
          WHERE own_previous_at IS NULL
             OR ROUND((julianday(occurred_at) - julianday(own_previous_at)) * 86400000) >= gap_ms
          GROUP BY interval_medication_id
        ),
        chain_runs AS (
          SELECT chain_id, MAX(occurred_at) AS run_from FROM d
          WHERE chain_previous_at IS NULL
             OR ROUND((julianday(occurred_at) - julianday(chain_previous_at)) * 86400000) >= gap_ms
          GROUP BY chain_id
        ),
        runs AS (
          SELECT d.id FROM d
            JOIN own_runs o ON o.interval_medication_id = d.interval_medication_id
            JOIN chain_runs c ON c.chain_id = d.chain_id
          WHERE d.occurred_at >= MIN(o.run_from, c.run_from)
        )
        SELECT e.* FROM timeline_entry e WHERE e.id IN (SELECT id FROM runs)
        UNION
        SELECT e.* FROM timeline_entry e
        WHERE e.group_id = ? AND e.kind = 'dose' AND e.deleted_at IS NULL
          AND e.occurred_at >= ? AND e.occurred_at < ?
          AND EXISTS (SELECT 1 FROM medication m
                      WHERE m.id = json_extract(e.details, '$.medicationId')
                        AND m.group_id = e.group_id AND m.deleted_at IS NULL)
        ORDER BY occurred_at, id`,
  params: [
    groupId,
    groupId,
    toLocalTimestamp(before),
    groupId,
    toLocalTimestamp(dosesFrom),
    toLocalTimestamp(before),
  ],
});

/**
 * The group's medication change entries from `from` on, deleted ones too:
 * deleting the timeline line doesn't undo the change. No end: schedule history
 * undoes every change later than the day it reads. And from before `from`, the
 * last stop of each medication (not deleted) stopped with no stop date: only
 * that entry says it was ever taken. The same rows as the server's
 * `timelineEntryService.scheduleChanges`.
 */
export const scheduleChangesQuery = (groupId: string, from: string | Date): LocalQuery => ({
  sql: `SELECT e.* FROM timeline_entry e
        WHERE e.group_id = ? AND e.kind = 'medicationChange' AND e.occurred_at >= ?
        UNION ALL
        SELECT e.* FROM timeline_entry e
        WHERE e.id IN (
          SELECT id FROM (
            SELECT s.id, s.occurred_at, ROW_NUMBER() OVER (
                PARTITION BY json_extract(s.details, '$.medicationId') ORDER BY s.occurred_at DESC, s.id DESC
              ) AS nth
            FROM timeline_entry s
            WHERE s.group_id = ? AND s.kind = 'medicationChange'
              AND json_extract(s.details, '$.change') = 'stopped'
              AND json_extract(s.details, '$.medicationId') IN (
                SELECT m.id FROM medication m
                WHERE m.group_id = ? AND m.deleted_at IS NULL
                  AND m.status <> 'current' AND m.stopped_on IS NULL)
          )
          WHERE nth = 1 AND occurred_at < ?)
        ORDER BY occurred_at, id`,
  params: [groupId, toLocalTimestamp(from), groupId, groupId, toLocalTimestamp(from)],
});

export type GivenAtRow = DeviceRow<typeof timelineEntries, "occurred_at">;

/** When one dose was given, as it was saved. */
export const givenAtQuery = (doseId: string): LocalQuery => ({
  sql: "SELECT occurred_at FROM timeline_entry WHERE id = ?",
  params: [doseId],
});

/**
 * When each of the group's medications was last given, however long ago (`medication_id`, `last_given`; none for one
 * never given): one pass over the group's given doses, never a pass per medication (B-313). The Dose sheet's choices
 * join it (`doseChoicesQuery`).
 */
export const lastGivenQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT json_extract(e.details, '$.medicationId') AS medication_id, MAX(e.occurred_at) AS last_given
        FROM timeline_entry e
        WHERE e.group_id = ? AND e.kind = 'dose' AND e.deleted_at IS NULL
          AND json_extract(e.details, '$.status') = 'given'
        GROUP BY medication_id
        ORDER BY medication_id`,
  params: [groupId],
});
export type LastGivenRow = Computed<{ medication_id: string; last_given: string }>;
