import type { DoseDetails, MedicationSchedule } from "../db/schema";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { medicationSchema, timelineEntrySchema } from "../db/schema";
import { assistantActionService, medicationPassService, medicationService } from ".";
import { zonedInstant } from "../domain/core/zonedDay";

// An assistant's doses of a medication every 8 hours from when given, sent in
// any order and sent again: none is lost, and a repeat adds nothing. The clock
// is pinned to noon on a past day. All data is fictional.

const LA = "America/Los_Angeles";
const at = (day: string, time: string) => zonedInstant(day, time, LA).toISOString();
const NOW = new Date(at("2026-06-15", "12:00"));
const ADDED = at("2026-01-05", "09:00");
const DAY = "2026-05-06";

type Extra = Pick<DoseDetails, "amount" | "note">;

const everyEight = (startsAt: string) => ({
  type: "interval" as const,
  everyMinutes: 480,
  from: "given" as const,
  startsAt,
});

const world = async () => {
  const { u, group } = await createWorld();
  const groupId = group.id;
  const add = async (schedule: MedicationSchedule, stoppedOn?: string) => {
    const { id: medicationId } = ok(
      await medicationService.create(
        u.caretaker.ctx,
        { groupId, name: "Atenolol", schedule },
        { changedAt: ADDED },
      ),
    )!;
    // The row too: a medication's slots start at its row.
    await getDb()
      .update(medicationSchema)
      .set({ createdAt: ADDED })
      .where(eq(medicationSchema.id, medicationId));
    if (stoppedOn)
      ok(
        await medicationService.update(
          u.caretaker.ctx,
          medicationId,
          { status: "completed", stoppedOn },
          { changedAt: at(stoppedOn, "15:00") },
        ),
      );
    /** Logs one dose, as one `log_dose` call does: its id, and whether it was there already. */
    const log = async (occurredAt: string, extra: Extra = {}) => {
      const { ids, alreadyLogged } = ok(
        await assistantActionService.run(
          u.caretaker.ctx,
          groupId,
          [{ type: "logDose", medicationId, status: "given", occurredAt, ...extra } as never],
          { via: "Test Claude", now: NOW },
        ),
      );
      return { id: ids[0]!, repeat: alreadyLogged.length > 0 };
    };
    const count = async () =>
      (
        await getDb().select().from(timelineEntrySchema).where(eq(timelineEntrySchema.groupId, groupId))
      ).filter((e) => e.kind === "dose" && (e.details as DoseDetails).medicationId === medicationId).length;
    return { log, count };
  };
  let medTimes = 0;
  const medTime = async (startsAt: string): Promise<MedicationSchedule> => {
    const pass = ok(
      await medicationPassService.create(u.owner.ctx, {
        groupId,
        name: `Comfort ${++medTimes}`,
        time: "08:00",
        timing: everyEight(startsAt),
      }),
    )!;
    return { type: "scheduled", slots: [{ passId: pass.id }] };
  };
  return { add, medTime };
};

describe("assistantActionService.run: doses on an interval counted from when given", () => {
  let w: Awaited<ReturnType<typeof world>>;
  beforeAll(async () => {
    w = await world();
  });

  it.each<[string, boolean, string, string?]>([
    ["of its own, due long before", false, at("2026-01-05", "00:00")],
    ["of its own, first due after the older dose", false, at(DAY, "16:00")],
    ["of its Med time", true, at("2026-01-05", "00:00")],
    ["of its own, since stopped", false, at("2026-01-05", "00:00"), "2026-05-10"],
    ["of its Med time, since stopped", true, at("2026-01-05", "00:00"), "2026-05-10"],
  ])(
    "%s: keeps an older dose sent after a newer one, each once",
    async (_, inMedTime, startsAt, stoppedOn) => {
      const schedule = inMedTime ? await w.medTime(startsAt) : everyEight(startsAt);
      const { log, count } = await w.add(schedule, stoppedOn);
      const newer = await log(at(DAY, "16:00"));
      const older = await log(at(DAY, "08:00"));
      expect([newer.repeat, older.repeat]).toEqual([false, false]);
      expect(older.id).not.toBe(newer.id);

      for (const time of ["16:00", "16:05", "15:55"])
        expect(await log(at(DAY, time))).toEqual({ id: newer.id, repeat: true });
      for (const time of ["08:00", "08:05"])
        expect(await log(at(DAY, time))).toEqual({ id: older.id, repeat: true });
      expect(await count()).toBe(2);
    },
  );

  it("keeps two doses an hour apart that answer two rounds of a shared Med time, each once", async () => {
    const schedule = await w.medTime(at(DAY, "08:00"));
    const [other, { log, count }] = [await w.add(schedule), await w.add(schedule)];
    // Fixes the next round at 16:00, open from 14:00.
    await other.log(at(DAY, "08:00"));
    const late = await log(at(DAY, "13:30"));
    const next = await log(at(DAY, "14:30"));
    expect([late.repeat, next.repeat]).toEqual([false, false]);
    expect(await log(at(DAY, "13:30"))).toEqual({ id: late.id, repeat: true });
    expect(await log(at(DAY, "14:30"))).toEqual({ id: next.id, repeat: true });
    expect(await count()).toBe(2);
  });

  // The first dose and the extra one at the same moment too: then the rows' random ids order them.
  it.each(["10:00", "11:00"])(
    "adds an extra dose at %s once, after a dose given long after it was due",
    async (time) => {
      // Enough rounds that both orders of the ids come up.
      for (let i = 0; i < 4; i++) {
        const { log, count } = await w.add(everyEight(at("2026-05-04", "08:00")));
        const first = await log(at(DAY, "10:00"), { amount: "1 tablet" });
        const extra = await log(at(DAY, time), { amount: "2 tablets" });
        expect([first.repeat, extra.repeat]).toEqual([false, false]);
        expect(await log(at(DAY, time), { amount: "2 tablets" })).toEqual({ id: extra.id, repeat: true });
        expect(await log(at(DAY, "10:00"), { amount: "1 tablet" })).toEqual({ id: first.id, repeat: true });
        expect(await count()).toBe(2);
      }
    },
  );

  it.each([
    ["answering a round", at("2026-01-05", "00:00")],
    ["too early for the first round", at(DAY, "16:00")],
  ])("makes one dose of two calls at once, %s", async (_, startsAt) => {
    const { log, count } = await w.add(everyEight(startsAt));
    const both = await Promise.all([log(at(DAY, "08:00")), log(at(DAY, "08:00"))]);
    expect(both[0].id).toBe(both[1].id);
    expect(await count()).toBe(1);
  });
});
