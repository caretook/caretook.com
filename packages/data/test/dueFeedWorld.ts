import type {
  MedicationSchedule,
  MedicationStatus,
  MedicationStopReason,
  PassTiming,
} from "../src/db/schema";

// One group's due feed as fixed rows, read the same by the server
// (`timelineEntryService.lastAnswers`, an integration test) and the device
// (`lastAnswersQuery`, over SQLite), so both assert the same ids. Plain data:
// no database or app code, so either side can load it. `dueFeedWorld()` builds
// a fresh world with new ids on every call, so test files seeding it into the
// same database (in parallel, too) never collide; `expected` names that
// world's own ids.
//
// A Med time every 8 hours from given, in UTC. Acetaminophen and Lorazepam
// share it: 08:00 both, then Acetaminophen at 19:00 and Lorazepam the next
// day at 02:00, both naming the 16:00 round. Read two days on, the next
// round is the one at 03:00 (19:00 + 8 h), as the full record reads it; fed
// only the sure-answer runs, it read 10:00. Haloperidol was taken off the
// Med time for a clock time, Morphine stopped three days before the read,
// and Oxycodone deleted: the feed keeps the first two's doses of the 7 days
// before yesterday, and none of Oxycodone's.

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

/** A new due feed world; `newId` makes its ids (fresh UUIDs by default). */
export const dueFeedWorld = ({ newId = () => crypto.randomUUID() }: { newId?: () => string } = {}) => {
  const passId = newId();
  const inPass: MedicationSchedule = { type: "scheduled", slots: [{ passId }] };

  const medication = (
    name: string,
    over: Partial<Omit<DueFeedWorldMedication, "id" | "name">> = {},
  ): DueFeedWorldMedication => ({
    id: newId(),
    name,
    schedule: inPass,
    status: "current",
    stoppedOn: null,
    stopReason: null,
    deleted: false,
    ...over,
  });

  const acetaminophen = medication("Acetaminophen");
  const lorazepam = medication("Lorazepam");
  const haloperidol = medication("Haloperidol", {
    schedule: { type: "scheduled", slots: [{ time: "09:00" }] },
  });
  const morphine = medication("Morphine", {
    status: "discontinued",
    stoppedOn: "2026-03-09",
    stopReason: "prescriberStopped",
  });
  const oxycodone = medication("Oxycodone", { deleted: true });

  const dose = (
    { id: medicationId }: DueFeedWorldMedication,
    occurredAt: string,
    scheduledFor: string | null,
  ): DueFeedWorldDose => ({
    id: newId(),
    medicationId,
    occurredAt,
    passId: scheduledFor ? passId : null,
    scheduledFor,
  });

  /** The doses, oldest first. */
  const doses = {
    haloperidolOld: dose(haloperidol, "2026-03-02T08:00:00.000Z", "08:00"),
    morphine1: dose(morphine, "2026-03-05T16:00:00.000Z", "16:00"),
    haloperidol1: dose(haloperidol, "2026-03-06T08:00:00.000Z", "08:00"),
    oxycodone1: dose(oxycodone, "2026-03-07T08:00:00.000Z", "08:00"),
    haloperidol2: dose(haloperidol, "2026-03-07T16:00:00.000Z", "16:00"),
    morphine2: dose(morphine, "2026-03-08T08:00:00.000Z", "08:00"),
    oxycodone2: dose(oxycodone, "2026-03-08T16:00:00.000Z", "16:00"),
    acetaminophen1: dose(acetaminophen, "2026-03-09T08:00:00.000Z", "08:00"),
    lorazepam1: dose(lorazepam, "2026-03-09T08:00:00.000Z", "08:00"),
    acetaminophen2: dose(acetaminophen, "2026-03-09T19:00:00.000Z", "16:00"),
    lorazepam2: dose(lorazepam, "2026-03-10T02:00:00.000Z", "16:00"),
    haloperidolToday: dose(haloperidol, "2026-03-12T09:00:00.000Z", null),
  };

  return {
    timeZone: "UTC",
    /** The day read, and the moment. */
    day: "2026-03-12",
    now: "2026-03-12T12:00:00.000Z",
    pass: {
      id: passId,
      name: "Comfort",
      time: "08:00",
      timing: {
        type: "interval",
        everyMinutes: 480,
        from: "given",
        startsAt: "2026-03-01T08:00:00.000Z",
      } satisfies PassTiming,
    },
    medications: [acetaminophen, lorazepam, haloperidol, morphine, oxycodone],
    doses: Object.values(doses),
    expected: {
      /**
       * `lastAnswers` before yesterday (2026-03-11) with the 7 days' doses from
       * 2026-03-04, oldest first (a tie by id, as `lastAnswers` sorts): every
       * live medication's (Haloperidol's from before then and today's left
       * out), none of deleted Oxycodone's.
       */
      lastAnswerIds: [
        doses.morphine1,
        doses.haloperidol1,
        doses.haloperidol2,
        doses.morphine2,
        doses.acetaminophen1,
        doses.lorazepam1,
        doses.acetaminophen2,
        doses.lorazepam2,
      ]
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))
        .map((d) => d.id),
      /** The Med time's next round, read from those answers: 19:00 + 8 h, overdue. */
      nextRoundAt: "2026-03-10T03:00:00.000Z",
      /** What the sure-answer runs of the current medications alone read (no `dosesFrom`): 02:00 + 8 h. */
      runsNextRoundAt: "2026-03-10T10:00:00.000Z",
    },
  } as const;
};

export type DueFeedWorld = ReturnType<typeof dueFeedWorld>;
