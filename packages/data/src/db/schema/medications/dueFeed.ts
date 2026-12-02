import { addDays } from "../../../domain/core/entryTiming";
import { startOfDay } from "../../../domain/core/zonedDay";

// What every reader of what's due (`dueDoses`) is fed, the same on the server
// and the device: every medication not deleted, whatever its status; the
// doses since yesterday began; before then, the sure-answer runs
// (`lastAnswers`) together with every such medication's doses of the 7 days
// before; and the schedule changes from 8 days back. A narrower feed (only
// current medications, only the runs, changes from two days back) reads a
// from-given interval chain differently from the full record once a dose came
// late, a medication was stopped or one left its Med time.

/** The days of doses before yesterday that `lastAnswers` returns for every medication. */
export const DUE_FEED_DOSE_DAYS = 7;

/** How many days back from the day read the schedule changes start. */
export const DUE_FEED_CHANGE_DAYS = 8;

export type DueFeedWindow = {
  /** The start of yesterday: the doses `dueDoses` takes apart begin here, `lastAnswers` end (exclusive). */
  answersBefore: Date;
  /** `DUE_FEED_DOSE_DAYS` days before `answersBefore`: where `lastAnswers`' every-medication doses begin. */
  dosesFrom: Date;
  /** `DUE_FEED_CHANGE_DAYS` days before the day read: where the schedule changes begin. */
  changesFrom: Date;
};

/** The feed's bounds for `day` ("YYYY-MM-DD", the day read), each a midnight in `timeZone`. */
export const dueFeedWindow = (day: string, timeZone: string): DueFeedWindow => ({
  answersBefore: startOfDay(addDays(day, -1), timeZone),
  dosesFrom: startOfDay(addDays(day, -1 - DUE_FEED_DOSE_DAYS), timeZone),
  changesFrom: startOfDay(addDays(day, -DUE_FEED_CHANGE_DAYS), timeZone),
});

/** Whether the feed takes a medication: any not deleted, current or stopped. */
export const isDueFeedMedication = (medication: { deletedAt: string | Date | null | undefined }) =>
  !medication.deletedAt;
