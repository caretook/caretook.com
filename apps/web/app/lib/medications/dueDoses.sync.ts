import type { SyncDb } from "../sync/index";
import type { PassRow } from "./medicationPasses.sync";
import type { MedicationRow, RecipientRow } from "./medications.sync";
import type { EntryRow, LocalQuery } from "../timeline/timeline.sync";
import type { IntervalAnchors } from "./medicationFormData";

import { useMemo } from "react";
import { scheduleChangesQuery } from "../appointments/visitPrep.sync";
import { useNow } from "../live-notes/editors.sync";
import { useRememberedQuery } from "../sync/useRememberedQuery";
import { intervalAnchors } from "./medicationFormData";
import { passesQuery, toPasses } from "./medicationPasses.sync";
import { isDoseEntry, recipientQuery, toMedicationEntries, toMedications } from "./medications.sync";
import { readRows, toLocalTimestamp, toTimelineEntries } from "../timeline/timeline.sync";
import type { DueDoses, DueDosesInput } from "@caretook/data/schema";
import { dueDoses } from "@caretook/data/schema";
import { dayInZone, dueFeedWindow } from "@caretook/data/domain";

// What's due today on this device: the group's medications (not deleted), its
// doses since yesterday began, the answers before then and the schedule
// changes, over the shared feed's bounds (`dueFeedWindow`, as the server reads
// them), and the recipient's zone, read locally (so it works offline) and fed
// to the pure `dueDoses` on a timer, so states move from upcoming to due to
// overdue without a reload. Today (the medications page), the Due now strip
// (the timeline) and the Dose sheet share it.

/** How often states are re-evaluated. */
export const DUE_TICK_MS = 30_000;

/**
 * The group's medications not deleted, whatever their status
 * (`isDueFeedMedication`): a stopped one's doses answered the rounds of an
 * interval pass it was in. The server's due feed takes the same ones.
 */
export const dueMedicationsQuery = (groupId: string): LocalQuery => ({
  sql: `SELECT * FROM medication
        WHERE group_id = ? AND deleted_at IS NULL
        ORDER BY name COLLATE NOCASE, id`,
  params: [groupId],
});

/** The group's doses (not deleted) from `from` on, oldest first. */
export const dosesSinceQuery = (groupId: string, from: Date): LocalQuery => ({
  sql: `SELECT * FROM timeline_entry
        WHERE group_id = ? AND kind = 'dose' AND deleted_at IS NULL AND occurred_at >= ?
        ORDER BY occurred_at, id`,
  params: [groupId, toLocalTimestamp(from)],
});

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

/** The due feed's bounds (`dueFeedWindow`) for the day `now` falls on in `timeZone`. */
export const dueFeedWindowAt = (now: Date, timeZone: string) =>
  dueFeedWindow(dayInZone(now, timeZone), timeZone);

const FALLBACK_ZONE = "UTC";

export type DueDosesRows = {
  /** Every one not deleted, whatever its status (`dueMedicationsQuery`). */
  medications: MedicationRow[];
  /** The group's passes, deleted ones too (a schedule naming one keeps its time). */
  passes: PassRow[];
  doses: EntryRow[];
  /** The doses before yesterday began: interval ones' sure-answer runs and the 7 days' (`lastAnswersQuery`). */
  lastAnswers: EntryRow[];
  /** The group's medication change entries since `dueChangesFrom`, deleted ones too. */
  changes: EntryRow[];
  recipient: RecipientRow[];
};

/** The group's passes as due doses and schedule wording need them: deleted ones too. */
export const duePassesQuery = (groupId: string) => passesQuery(groupId, { includeDeleted: true });

const NO_ROWS: never[] = [];

/**
 * A loader's first read, so a screen renders complete before the live
 * queries take over; with `now`, what was due then (quick entry's pass at a
 * time of its own).
 */
export async function loadDueDoses(db: SyncDb, groupId: string, now = new Date()): Promise<DueDosesRows> {
  const [recipient, passes] = await Promise.all([
    readRows<RecipientRow>(db, recipientQuery(groupId)),
    readRows<PassRow>(db, duePassesQuery(groupId)),
  ]);
  const zone = recipient[0]?.time_zone || FALLBACK_ZONE;
  const feed = dueFeedWindowAt(now, zone);
  const [medications, doses, lastAnswers, changes] = await Promise.all([
    readRows<MedicationRow>(db, dueMedicationsQuery(groupId)),
    readRows<EntryRow>(db, dosesSinceQuery(groupId, feed.answersBefore)),
    readRows<EntryRow>(db, lastAnswersQuery(groupId, feed.answersBefore, feed.dosesFrom)),
    readRows<EntryRow>(db, scheduleChangesQuery(groupId, feed.changesFrom)),
  ]);
  return { medications, passes, doses, lastAnswers, changes, recipient };
}

/** The rows as the engine reads them (`dueDoses`, `givenByName`). */
export const toDueDosesInput = (rows: DueDosesRows, now: Date) =>
  ({
    medications: toMedications(rows.medications),
    passes: toPasses(rows.passes),
    doses: toMedicationEntries(rows.doses).filter(isDoseEntry),
    lastAnswers: toMedicationEntries(rows.lastAnswers).filter(isDoseEntry),
    changes: toTimelineEntries(rows.changes),
    now,
    timeZone: rows.recipient[0]?.time_zone || FALLBACK_ZONE,
  }) satisfies DueDosesInput;

/** The pure part: rows in, `dueDoses` out. */
export const toDueDoses = (rows: DueDosesRows, now: Date): DueDoses => dueDoses(toDueDosesInput(rows, now));

/**
 * A medication's last due time, last answer and next interval dose, as
 * `dueDoses` reads them now: what the edit sheet's Next dose at starts from.
 */
export async function loadIntervalAnchors(
  db: SyncDb,
  groupId: string,
  medicationId: string,
  now = new Date(),
): Promise<IntervalAnchors> {
  const rows = await loadDueDoses(db, groupId, now);
  return intervalAnchors({
    due: toDueDoses(rows, now),
    lastAnswers: toMedicationEntries(rows.lastAnswers).filter(isDoseEntry),
    medicationId,
    now,
  });
}

/**
 * Today's slots, yesterday's missed ones and the as-needed counts, live and
 * re-evaluated every `DUE_TICK_MS`. `initial` is a loader's `loadDueDoses`
 * (pass the same object while it's unchanged). Left out, the queries read
 * through the tile cache (`useRememberedQuery`): `ready` is true once every
 * query has an answer, remembered from earlier this session or live, and
 * `fresh` once every one has answered live. Before `ready` a screen shows a
 * skeleton rather than every slot as due; while not `fresh` it shows the
 * remembered answer dimmed, and offers no action on it.
 */
export function useDueDoses(groupId: string, initial?: DueDosesRows) {
  const now = useNow(DUE_TICK_MS);
  const recipientQ = recipientQuery(groupId);
  const recipient = useRememberedQuery<RecipientRow>(
    { groupId, name: "dueDoses:recipient" },
    recipientQ,
    initial?.recipient,
  );
  const zone = recipient.value?.[0]?.time_zone || FALLBACK_ZONE;
  const passRows = useRememberedQuery<PassRow>(
    { groupId, name: "dueDoses:passes" },
    duePassesQuery(groupId),
    initial?.passes,
  );
  const passValue = passRows.value ?? NO_ROWS;
  const passes = useMemo(() => toPasses(passValue), [passValue]);
  // Keyed on the day, so the query only changes at midnight.
  const day = dayInZone(new Date(now), zone);
  const feed = useMemo(() => dueFeedWindow(day, zone), [day, zone]);
  const medications = useRememberedQuery<MedicationRow>(
    { groupId, name: "dueDoses:medications" },
    dueMedicationsQuery(groupId),
    initial?.medications,
  );
  const doses = useRememberedQuery<EntryRow>(
    { groupId, name: "dueDoses:doses" },
    dosesSinceQuery(groupId, feed.answersBefore),
    initial?.doses,
  );
  const lastAnswers = useRememberedQuery<EntryRow>(
    { groupId, name: "dueDoses:lastAnswers" },
    lastAnswersQuery(groupId, feed.answersBefore, feed.dosesFrom),
    initial?.lastAnswers,
  );
  const changes = useRememberedQuery<EntryRow>(
    { groupId, name: "dueDoses:changes" },
    scheduleChangesQuery(groupId, feed.changesFrom),
    initial?.changes,
  );

  const rows = [recipient, medications, passRows, doses, lastAnswers, changes];
  const medicationValue = medications.value ?? NO_ROWS;
  const doseValue = doses.value ?? NO_ROWS;
  const lastAnswerValue = lastAnswers.value ?? NO_ROWS;
  const changeValue = changes.value ?? NO_ROWS;
  const recipientValue = recipient.value ?? NO_ROWS;
  const due = useMemo(
    () =>
      toDueDoses(
        {
          medications: medicationValue,
          passes: passValue,
          doses: doseValue,
          lastAnswers: lastAnswerValue,
          changes: changeValue,
          recipient: recipientValue,
        },
        new Date(now),
      ),
    [medicationValue, passValue, doseValue, lastAnswerValue, changeValue, recipientValue, now],
  );
  const answers = useMemo(() => toMedicationEntries(lastAnswerValue).filter(isDoseEntry), [lastAnswerValue]);
  // Every query's rows as read, for what's due at another moment (`toDueDosesInput`).
  const dueRows = useMemo(
    (): DueDosesRows => ({
      medications: medicationValue,
      passes: passValue,
      doses: doseValue,
      lastAnswers: lastAnswerValue,
      changes: changeValue,
      recipient: recipientValue,
    }),
    [medicationValue, passValue, doseValue, lastAnswerValue, changeValue, recipientValue],
  );
  // Nothing is known until every query has an answer: before then, every
  // slot would read as unanswered.
  const ready = rows.every((r) => r.value !== undefined);
  const fresh = rows.every((r) => r.fresh);
  return { due, ready, fresh, timeZone: zone, now, passes, lastAnswers: answers, rows: dueRows };
}
