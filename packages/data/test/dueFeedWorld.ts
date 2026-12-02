import type {
  MedicationSchedule,
  MedicationStatus,
  MedicationStopReason,
  PassTiming,
} from "../src/db/schema";

// One group's due feed as fixed rows, read the same by the server
// (`timelineEntryService.lastAnswers`, an integration test) and the device
// (`lastAnswersQuery`, over SQLite), so both assert the same ids. Plain data:
// no database or app code, so either side can load it.
//
// A Med time every 8 hours from given, in UTC. Acetaminophen and Lorazepam
// share it: 08:00 both, then Acetaminophen at 19:00 and Lorazepam the next
// day at 02:00, both naming the 16:00 round. Read two days on, the next
// round is the one at 03:00 (19:00 + 8 h), as the full record reads it; fed
// only the sure-answer runs, it read 10:00. Haloperidol was taken off the
// Med time for a clock time, Morphine stopped three days before the read,
// and Oxycodone deleted: the feed keeps the first two's doses of the 7 days
// before yesterday, and none of Oxycodone's.

const PASS_ID = "7d1e5a90-3c2b-4f6e-8a1d-2b9c4e6f0a01";

export type DueFeedWorldMedication = {
  id: string;
  name: string;
  schedule: MedicationSchedule;
  status: MedicationStatus;
  stoppedOn: string | null;
  stopReason: MedicationStopReason | null;
  /** Deleted after its doses were logged (they stay on the timeline). */
  deleted: boolean;
};

export type DueFeedWorldDose = {
  id: string;
  medicationId: string;
  /** ISO 8601. */
  occurredAt: string;
  passId: string | null;
  scheduledFor: string | null;
};

const inPass: MedicationSchedule = { type: "scheduled", slots: [{ passId: PASS_ID }] };

const medication = (
  id: string,
  name: string,
  over: Partial<Omit<DueFeedWorldMedication, "id" | "name">> = {},
): DueFeedWorldMedication => ({
  id,
  name,
  schedule: inPass,
  status: "current",
  stoppedOn: null,
  stopReason: null,
  deleted: false,
  ...over,
});

const ACETAMINOPHEN = medication("7d1e5a90-3c2b-4f6e-8a1d-2b9c4e6f0b01", "Acetaminophen");
const LORAZEPAM = medication("7d1e5a90-3c2b-4f6e-8a1d-2b9c4e6f0b02", "Lorazepam");
const HALOPERIDOL = medication("7d1e5a90-3c2b-4f6e-8a1d-2b9c4e6f0b03", "Haloperidol", {
  schedule: { type: "scheduled", slots: [{ time: "09:00" }] },
});
const MORPHINE = medication("7d1e5a90-3c2b-4f6e-8a1d-2b9c4e6f0b04", "Morphine", {
  status: "discontinued",
  stoppedOn: "2026-03-09",
  stopReason: "prescriberStopped",
});
const OXYCODONE = medication("7d1e5a90-3c2b-4f6e-8a1d-2b9c4e6f0b05", "Oxycodone", { deleted: true });

const dose = (
  id: string,
  { id: medicationId }: DueFeedWorldMedication,
  occurredAt: string,
  scheduledFor: string | null,
): DueFeedWorldDose => ({
  id,
  medicationId,
  occurredAt,
  passId: scheduledFor ? PASS_ID : null,
  scheduledFor,
});

const D = "7d1e5a90-3c2b-4f6e-8a1d-2b9c4e6f0c";

/** The doses, oldest first. */
const DOSES = {
  haloperidolOld: dose(`${D}01`, HALOPERIDOL, "2026-03-02T08:00:00.000Z", "08:00"),
  morphine1: dose(`${D}02`, MORPHINE, "2026-03-05T16:00:00.000Z", "16:00"),
  haloperidol1: dose(`${D}03`, HALOPERIDOL, "2026-03-06T08:00:00.000Z", "08:00"),
  oxycodone1: dose(`${D}04`, OXYCODONE, "2026-03-07T08:00:00.000Z", "08:00"),
  haloperidol2: dose(`${D}05`, HALOPERIDOL, "2026-03-07T16:00:00.000Z", "16:00"),
  morphine2: dose(`${D}06`, MORPHINE, "2026-03-08T08:00:00.000Z", "08:00"),
  oxycodone2: dose(`${D}07`, OXYCODONE, "2026-03-08T16:00:00.000Z", "16:00"),
  acetaminophen1: dose(`${D}08`, ACETAMINOPHEN, "2026-03-09T08:00:00.000Z", "08:00"),
  lorazepam1: dose(`${D}09`, LORAZEPAM, "2026-03-09T08:00:00.000Z", "08:00"),
  acetaminophen2: dose(`${D}10`, ACETAMINOPHEN, "2026-03-09T19:00:00.000Z", "16:00"),
  lorazepam2: dose(`${D}11`, LORAZEPAM, "2026-03-10T02:00:00.000Z", "16:00"),
  haloperidolToday: dose(`${D}12`, HALOPERIDOL, "2026-03-12T09:00:00.000Z", null),
};

export const DUE_FEED_WORLD = {
  timeZone: "UTC",
  /** The day read, and the moment. */
  day: "2026-03-12",
  now: "2026-03-12T12:00:00.000Z",
  pass: {
    id: PASS_ID,
    name: "Comfort",
    time: "08:00",
    timing: {
      type: "interval",
      everyMinutes: 480,
      from: "given",
      startsAt: "2026-03-01T08:00:00.000Z",
    } satisfies PassTiming,
  },
  medications: [ACETAMINOPHEN, LORAZEPAM, HALOPERIDOL, MORPHINE, OXYCODONE],
  doses: Object.values(DOSES),
} as const;

export const DUE_FEED_EXPECTED = {
  /**
   * `lastAnswers` before yesterday (2026-03-11) with the 7 days' doses from
   * 2026-03-04, oldest first: every live medication's (Haloperidol's from
   * before then and today's left out), none of deleted Oxycodone's.
   */
  lastAnswerIds: [
    DOSES.morphine1.id,
    DOSES.haloperidol1.id,
    DOSES.haloperidol2.id,
    DOSES.morphine2.id,
    DOSES.acetaminophen1.id,
    DOSES.lorazepam1.id,
    DOSES.acetaminophen2.id,
    DOSES.lorazepam2.id,
  ],
  /** The Med time's next round, read from those answers: 19:00 + 8 h, overdue. */
  nextRoundAt: "2026-03-10T03:00:00.000Z",
  /** What the sure-answer runs of the current medications alone read (no `dosesFrom`): 02:00 + 8 h. */
  runsNextRoundAt: "2026-03-10T10:00:00.000Z",
} as const;
