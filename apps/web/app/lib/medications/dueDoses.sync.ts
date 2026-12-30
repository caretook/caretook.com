import type { SyncDb } from "../sync/index";
import type { PassRow } from "./medicationPasses.sync";
import type { MedicationRow, RecipientRow } from "./medications.sync";
import type { EntryRow, LocalQuery } from "../timeline/timeline.sync";
import type { IntervalAnchors } from "./medicationFormData";

import { useMemo } from "react";
import { lastAnswersQuery, scheduleChangesQuery } from "./doseFeed.sync";
import { activeWords } from "../i18n/useWords";
import { useNow } from "../live-notes/editors.sync";
import { useRememberedQuery } from "../sync/useRememberedQuery";
import { intervalAnchors } from "./medicationFormData";
import { passesQuery, toPasses } from "./medicationPasses.sync";
import { isDoseEntry, recipientQuery, toMedicationEntries, toMedications } from "./medications.sync";
import { readRows, toLocalTimestamp, toTimelineEntries } from "../timeline/timeline.sync";
import type { DueDoses, DueDosesInput } from "@caretook/data/schema";
import { dueDoses, scheduleHasPass, toldApart } from "@caretook/data/schema";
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
    medications: toldApart(toMedications(rows.medications), activeWords(), (m) => m.status === "current"),
    passes: toPasses(rows.passes),
    doses: toMedicationEntries(rows.doses).filter(isDoseEntry),
    lastAnswers: toMedicationEntries(rows.lastAnswers).filter(isDoseEntry),
    changes: toTimelineEntries(rows.changes),
    now,
    timeZone: rows.recipient[0]?.time_zone || FALLBACK_ZONE,
  }) satisfies DueDosesInput;

/**
 * Whether a med time has a current medication in it: a give of it that writes
 * nothing, with one, is refused as already given (an as-needed one's
 * `asNeededGivenThen`), without, as having none.
 */
export const passHasCurrentMedications = (medications: DueDosesInput["medications"], passId: string) =>
  medications.some((m) => m.status === "current" && scheduleHasPass(m.schedule, passId));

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
