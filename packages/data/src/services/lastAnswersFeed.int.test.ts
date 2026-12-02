import type { DueDose, DueMedication } from "../db/schema";

import { beforeAll, describe, expect, it } from "vitest";
import { dueDoses, scheduleWithPasses } from "../db/schema";
import { dueFeedWindow, isDueFeedMedication } from "../domain/medications/dueFeed";
import { DUE_FEED_EXPECTED, DUE_FEED_WORLD } from "../../test/dueFeedWorld";
import { createGroup, createUser, ok } from "../../test/fixtures";
import { medicationPassService, medicationService, timelineEntryService } from ".";

// The server's due feed over the shared fixture world (`dueFeedWorld.ts`):
// `lastAnswers` returns the sure-answer runs together with every live
// medication's doses of the 7 days before yesterday, so a from-given chain
// reads as the full record does.

const W = DUE_FEED_WORLD;
const NOW = new Date(W.now);
const WINDOW = dueFeedWindow(W.day, W.timeZone);
const BEFORE = WINDOW.answersBefore.toISOString();
const DOSES_FROM = WINDOW.dosesFrom.toISOString();

const nameOf = new Map(W.medications.map((m) => [m.id, m.name]));

/** The world's medications as `dueDoses` reads them (added well before the doses). */
const medications: DueMedication[] = W.medications.map((m) => ({
  id: m.id,
  name: m.name,
  strength: null,
  dose: null,
  schedule: m.schedule,
  status: m.status,
  deletedAt: m.deleted ? W.now : null,
  createdAt: "2026-01-01T00:00:00.000Z",
  startedOn: null,
  stoppedOn: m.stoppedOn,
}));

const feedMedications = medications.filter(isDueFeedMedication);

let world: Awaited<ReturnType<typeof makeWorld>>;

const makeWorld = async () => {
  const owner = await createUser("owner");
  const { group } = await createGroup(owner, []);
  const groupId = group.id;
  ok(await medicationPassService.create(owner.ctx, { groupId, ...W.pass }));
  for (const m of W.medications)
    ok(
      await medicationService.create(owner.ctx, {
        id: m.id,
        groupId,
        name: m.name,
        schedule: m.schedule,
        status: m.status,
        stoppedOn: m.stoppedOn,
        stopReason: m.stopReason,
      }),
    );
  for (const d of W.doses)
    ok(
      await timelineEntryService.create(owner.ctx, {
        id: d.id,
        groupId,
        kind: "dose",
        occurredAt: d.occurredAt,
        timeZone: W.timeZone,
        details: {
          medicationId: d.medicationId,
          status: "given",
          ...(d.passId ? { passId: d.passId, scheduledFor: d.scheduledFor } : {}),
        },
      }),
    );
  for (const m of W.medications) if (m.deleted) ok(await medicationService.remove(owner.ctx, m.id));
  const passes = ok(await medicationPassService.list(owner.ctx, { groupId })).data;

  const lastAnswers = (dosesFrom?: string, read: readonly DueMedication[] = feedMedications) =>
    timelineEntryService
      .lastAnswers(owner.ctx, {
        groupId,
        medications: read.map((m) => ({ ...m, schedule: scheduleWithPasses(m.schedule, passes) })),
        before: BEFORE,
        dosesFrom,
      })
      .then(ok);

  /** Each medication's open rounds read from these answers, as "Name at state". */
  const openRounds = (answers: readonly DueDose[]) => {
    const doses: DueDose[] = W.doses
      .filter((d) => d.occurredAt >= BEFORE)
      .map((d) => ({
        id: d.id,
        occurredAt: d.occurredAt,
        details: { medicationId: d.medicationId, status: "given" },
        createdBy: owner.user.id,
      }));
    const due = dueDoses({
      medications: feedMedications,
      passes,
      doses,
      lastAnswers: answers,
      changes: [],
      now: NOW,
      timeZone: W.timeZone,
    });
    return due.matched
      .filter((s) => s.passId === W.pass.id && !s.dose && s.state !== "missed")
      .map((s) => `${s.medication.name} ${s.at} ${s.state}`);
  };

  return { lastAnswers, openRounds };
};

describe("lastAnswers with the 7 days' doses", () => {
  beforeAll(async () => {
    world = await makeWorld();
  });

  it("returns the runs with every live medication's doses from dosesFrom to before, oldest first", async () => {
    const answers = await world.lastAnswers(DOSES_FROM);
    expect(answers.map((d) => d.id)).toEqual(DUE_FEED_EXPECTED.lastAnswerIds);
    expect(new Set(answers.map((d) => d.id)).size).toBe(answers.length);
    expect(answers.every((d) => d.occurredAt >= DOSES_FROM && d.occurredAt < BEFORE)).toBe(true);
  });

  it("keeps a medication's doses after it was taken off its interval", async () => {
    const answers = await world.lastAnswers(DOSES_FROM);
    expect(answers.filter((d) => nameOf.get(d.details.medicationId) === "Haloperidol")).toEqual([
      expect.objectContaining({ occurredAt: "2026-03-06T08:00:00.000Z" }),
      expect.objectContaining({ occurredAt: "2026-03-07T16:00:00.000Z" }),
    ]);
  });

  it("keeps a medication's doses of the last 7 days after it was stopped three days ago", async () => {
    const answers = await world.lastAnswers(DOSES_FROM);
    expect(
      answers.filter((d) => nameOf.get(d.details.medicationId) === "Morphine").map((d) => d.occurredAt),
    ).toEqual(["2026-03-05T16:00:00.000Z", "2026-03-08T08:00:00.000Z"]);
  });

  it("leaves out a deleted medication's doses", async () => {
    const answers = await world.lastAnswers(DOSES_FROM);
    expect(answers.some((d) => nameOf.get(d.details.medicationId) === "Oxycodone")).toBe(false);
  });

  it("returns only the runs without dosesFrom", async () => {
    const answers = await world.lastAnswers();
    expect(answers.some((d) => nameOf.get(d.details.medicationId) === "Haloperidol")).toBe(false);
    expect(answers.map((d) => d.id)).not.toContain(DUE_FEED_EXPECTED.lastAnswerIds[0]);
  });

  // Every 8 hours from given: A 08:00, B 08:00, A 19:00, B next day 02:00 (both naming 16:00).
  it("reads the next round at 03:00 two days on", async () => {
    const at = DUE_FEED_EXPECTED.nextRoundAt;
    expect(world.openRounds(await world.lastAnswers(DOSES_FROM))).toEqual([
      `Acetaminophen ${at} overdue`,
      `Lorazepam ${at} overdue`,
    ]);
  });

  it("read 10:00 from the sure-answer runs of current medications alone", async () => {
    const at = DUE_FEED_EXPECTED.runsNextRoundAt;
    const current = feedMedications.filter((m) => m.status === "current");
    expect(world.openRounds(await world.lastAnswers(undefined, current))).toEqual([
      `Acetaminophen ${at} overdue`,
      `Lorazepam ${at} overdue`,
    ]);
  });
});
