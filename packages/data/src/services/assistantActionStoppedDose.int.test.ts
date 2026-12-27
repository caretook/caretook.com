import type { DueDose, DueMedication, MedicationSchedule } from "../db/schema";

import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { dueDoses, isDoseDetails, medicationSchema, timelineEntrySchema } from "../db/schema";
import { isError } from "../errors";
import { assistantActionService, medicationPassService, medicationService, timelineEntryService } from ".";
import { zonedInstant } from "../domain/core/zonedDay";
import { dueFeedWindow } from "../domain/medications/dueFeed";

// An assistant's old doses of a stopped medication: taken up to and including
// the day it stopped, in the recipient's zone, or on any day before today when
// that day isn't known. The clock is pinned to noon on a past day. All data is
// fictional.

const LA = "America/Los_Angeles";
const TODAY = "2026-06-15";
const at = (day: string, time: string) => zonedInstant(day, time, LA).toISOString();
const NOW = new Date(at(TODAY, "12:00"));
const ADDED = at("2026-01-05", "09:00");

const world = async () => {
  const { u, group } = await createWorld();
  const groupId = group.id;
  const comfort = ok(
    await medicationPassService.create(u.owner.ctx, {
      groupId,
      name: "Comfort",
      time: "08:00",
      timing: { type: "interval", everyMinutes: 480, from: "given", startsAt: at("2026-01-05", "08:00") },
    }),
  )!;
  /** A medication in the every-8-hours Med time; stopped ones share its rounds. */
  const add = async (name: string, stop?: { stoppedOn: string | null }) => {
    const medication = ok(
      await medicationService.create(
        u.caretaker.ctx,
        {
          groupId,
          name,
          schedule: { type: "scheduled", slots: [{ passId: comfort.id }] },
          ...(stop && { status: "completed" as const, ...stop }),
        },
        { changedAt: ADDED },
      ),
    )!;
    // The row too: a medication's slots start at its row.
    await getDb()
      .update(medicationSchema)
      .set({ createdAt: ADDED })
      .where(eq(medicationSchema.id, medication.id));
    return medication;
  };
  /** Logs one dose: "written", or the refusal's code and message. */
  const log = async (medicationId: string, occurredAt: string) => {
    const res = await assistantActionService.run(
      u.caretaker.ctx,
      groupId,
      [{ type: "logDose", medicationId, status: "given", occurredAt }],
      { via: "Test Claude", now: NOW },
    );
    return isError(res) ? { code: res.code, message: res.message } : "written";
  };
  const doses = async () =>
    (await getDb().select().from(timelineEntrySchema).where(eq(timelineEntrySchema.groupId, groupId)))
      .filter((e) => e.kind === "dose")
      .flatMap((e) =>
        isDoseDetails(e.details)
          ? [{ id: e.id, occurredAt: new Date(e.occurredAt).toISOString(), details: e.details }]
          : [],
      );
  /** What's due now, read as Today reads it (`dueFeedWindow`). */
  const due = async () => {
    const feed = dueFeedWindow(TODAY, LA);
    const before = feed.answersBefore.toISOString();
    const passes = ok(await medicationPassService.list(u.owner.ctx, { groupId })).data;
    const medications = ok(await medicationService.list(u.owner.ctx, { groupId })).data as DueMedication[];
    const lastAnswers = ok(
      await timelineEntryService.lastAnswers(u.owner.ctx, {
        groupId,
        medications: medications.map((m) => ({
          ...m,
          schedule: { ...comfort.timing, type: "interval", passId: comfort.id } as DueMedication["schedule"],
        })),
        before,
        dosesFrom: feed.dosesFrom.toISOString(),
      }),
    );
    const changes = ok(
      await timelineEntryService.scheduleChanges(u.owner.ctx, {
        groupId,
        from: feed.changesFrom.toISOString(),
      }),
    );
    const recent: DueDose[] = (await doses()).filter((d) => d.occurredAt >= before);
    const read = dueDoses({
      medications,
      passes,
      doses: recent,
      lastAnswers,
      changes,
      now: NOW,
      timeZone: LA,
    });
    return read.matched.map((s) => [s.medication.name, s.at, s.state]);
  };
  return { u, groupId, add, log, doses, due };
};

describe("assistantActionService.run: an old dose of a stopped medication", () => {
  it("is written up to the stop day in the recipient's zone and refused after it, today's doses unchanged", async () => {
    const w = await world();
    const current = await w.add("Morphine");
    const stopped = await w.add("Atenolol", { stoppedOn: "2026-05-01" });
    expect(await w.log(current.id, at("2026-06-14", "23:00"))).toBe("written");
    const before = await w.due();
    expect(before.some(([name, , state]) => name === "Morphine" && state !== "given")).toBe(true);

    const yearBack = at("2025-06-15", "08:00");
    // 23:30 in Los Angeles is already the next day in UTC.
    const stopDay = at("2026-05-01", "23:30");
    expect(stopDay.slice(0, 10)).toBe("2026-05-02");
    expect(await w.log(stopped.id, yearBack)).toBe("written");
    expect(await w.log(stopped.id, stopDay)).toBe("written");
    expect(await w.log(stopped.id, at("2026-05-02", "00:30"))).toEqual({
      code: "assistantActionService:medicationStopped",
      message: "Atenolol stopped on 2026-05-01. Doses can be logged up to that day.",
    });

    const written = (await w.doses()).filter((d) => d.details.medicationId === stopped.id);
    expect(written.map((d) => d.occurredAt).sort()).toEqual([yearBack, stopDay]);
    expect(await w.due()).toEqual(before);
  });

  it("with no stop date is written for yesterday and refused for today, in the recipient's zone", async () => {
    const w = await world();
    const stopped = await w.add("Atenolol", { stoppedOn: null });
    // Today's date in UTC, still yesterday for the recipient.
    expect(await w.log(stopped.id, at("2026-06-14", "23:30"))).toBe("written");
    expect(await w.log(stopped.id, at(TODAY, "00:30"))).toEqual({
      code: "assistantActionService:medicationStopped",
      message: "Atenolol has stopped. Only doses from before today can be logged.",
    });
    expect(await w.doses()).toHaveLength(1);
  });

  it("of a deleted medication is still refused", async () => {
    const w = await world();
    const stopped = await w.add("Atenolol", { stoppedOn: "2026-05-01" });
    ok(await medicationService.remove(w.u.caretaker.ctx, stopped.id));
    expect(await w.log(stopped.id, at("2026-04-01", "08:00"))).toMatchObject({
      code: "assistantActionService:medicationGone",
    });
    expect(await w.doses()).toEqual([]);
  });
});

describe("assistantActionService.run: an old dose of a stopped, scheduled medication, sent again", () => {
  const STOP_DAY = "2026-05-10";
  const interval = (from: "due" | "given") => ({
    type: "interval" as const,
    everyMinutes: 480,
    from,
    startsAt: at("2026-01-05", "00:00"),
  });
  type Kind = "clock" | "medTime" | "interval" | "intervalMedTime" | "fromGiven";
  type Extra = { amount?: string; note?: string };

  const scheduledWorld = async () => {
    const { u, group } = await createWorld();
    const groupId = group.id;
    const passSlot = async (
      name: string,
      timing?: ReturnType<typeof interval>,
    ): Promise<MedicationSchedule> => {
      const pass = ok(
        await medicationPassService.create(u.owner.ctx, { groupId, name, time: "08:00", timing }),
      )!;
      return { type: "scheduled", slots: [{ passId: pass.id }] };
    };
    const schedules: Record<Kind, MedicationSchedule> = {
      clock: { type: "scheduled", slots: [{ time: "08:00" }, { time: "23:30" }] },
      medTime: await passSlot("Breakfast"),
      interval: interval("due"),
      intervalMedTime: await passSlot("Comfort", interval("due")),
      fromGiven: interval("given"),
    };
    /** A medication taken until `STOP_DAY`, the day itself known or not; returns what logs its doses. */
    return async (kind: Kind, stoppedOn: string | null = STOP_DAY) => {
      const { id: medicationId } = ok(
        await medicationService.create(
          u.caretaker.ctx,
          { groupId, name: "Atenolol", schedule: schedules[kind] },
          { changedAt: ADDED },
        ),
      )!;
      await getDb()
        .update(medicationSchema)
        .set({ createdAt: ADDED })
        .where(eq(medicationSchema.id, medicationId));
      ok(
        await medicationService.update(
          u.caretaker.ctx,
          medicationId,
          { status: "completed", stoppedOn },
          { changedAt: at(STOP_DAY, "15:00") },
        ),
      );
      return async (occurredAt: string, extra: Extra = {}) => {
        const { ids, alreadyLogged } = ok(
          await assistantActionService.run(
            u.caretaker.ctx,
            groupId,
            [{ type: "logDose", medicationId, status: "given", occurredAt, ...extra }],
            { via: "Test Claude", now: NOW },
          ),
        );
        return { id: ids[0], repeat: alreadyLogged.length > 0 };
      };
    };
  };
  let stopped: Awaited<ReturnType<typeof scheduledWorld>>;
  beforeAll(async () => {
    stopped = await scheduledWorld();
  });

  it.each<[string, Kind, string | null]>([
    ["at a clock time", "clock", STOP_DAY],
    ["in a Med time", "medTime", STOP_DAY],
    ["every 8 hours", "interval", STOP_DAY],
    ["in a Med time every 8 hours", "intervalMedTime", STOP_DAY],
    ["at a clock time, its stop day unknown", "clock", null],
    ["every 8 hours, its stop day unknown", "interval", null],
  ])("%s: adds nothing, unless it says something else", async (_, kind, stoppedOn) => {
    const log = await stopped(kind, stoppedOn);
    const when = at("2026-05-06", "08:10");
    const first = await log(when);
    expect(first.repeat).toBe(false);
    expect(await log(when)).toEqual({ id: first.id, repeat: true });

    const more = await log(when, { amount: "2 tablets" });
    expect(more.repeat).toBe(false);
    expect(await log(when, { amount: "2 tablets" })).toEqual({ id: more.id, repeat: true });
    expect((await log(when, { note: "With food" })).repeat).toBe(false);
    expect((await log(at("2026-05-05", "08:10"))).repeat).toBe(false);
  });

  it("on the stop day is a dose of its own, not the last one before it", async () => {
    const log = await stopped("clock");
    expect((await log(at("2026-05-09", "23:40"))).repeat).toBe(false);
    expect((await log(at(STOP_DAY, "00:10"))).repeat).toBe(false);
  });

  it("every 8 hours from when given, keeps an older dose logged after a newer one", async () => {
    const log = await stopped("fromGiven");
    expect((await log(at("2026-05-06", "16:00"))).repeat).toBe(false);
    expect((await log(at("2026-05-06", "08:00"))).repeat).toBe(false);
  });
});

describe("a dose at night with no slot near", () => {
  const evening = async () => {
    const w = await world();
    const medication = ok(
      await medicationService.create(
        w.u.caretaker.ctx,
        {
          groupId: w.groupId,
          name: "Tylenol",
          schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
        },
        { changedAt: ADDED },
      ),
    )!;
    await getDb()
      .update(medicationSchema)
      .set({ createdAt: ADDED })
      .where(eq(medicationSchema.id, medication.id));
    const named = async () =>
      (await w.doses()).map((d) => d.details.scheduledFor ?? null).sort((a, b) => (a ? (b ? 0 : -1) : 1));
    return { ...w, id: medication.id, named };
  };

  it("is written against last night's, and a retry adds nothing", async () => {
    const { log, id, named } = await evening();
    expect(await log(id, at(TODAY, "02:05"))).toBe("written");
    expect(await log(id, at(TODAY, "02:06"))).toBe("written");
    expect(await named()).toEqual(["20:00"]);
  });

  it("hours after last night's was given is a dose of its own, never lost as a repeat", async () => {
    const { log, id, named } = await evening();
    expect(await log(id, at("2026-06-14", "20:05"))).toBe("written");
    expect(await log(id, at(TODAY, "02:05"))).toBe("written");
    expect(await named()).toEqual(["20:00", null]);
  });
});
