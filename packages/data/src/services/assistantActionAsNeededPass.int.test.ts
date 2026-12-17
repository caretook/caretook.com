import type { PassTiming } from "../db/schema";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import {
  asNeededGivenThen,
  doseSlotId,
  medicationSchema,
  nothingAtThatTime,
  parseQuickEntry,
  timelineEntrySchema,
} from "../db/schema";
import { isError } from "../errors";
import { assistantActionService, medicationPassService, medicationService } from ".";
import { addDays } from "../domain/core/entryTiming";
import { dayInZone, timeInZone, zonedInstant } from "../domain/core/zonedDay";

// An as-needed Med time given by name on the server's runner: "gave comfort kit
// at 3pm" gives each of its current medications at 15:00 as one round, a replay
// or a second naming in one batch (B-1457) gives nothing more, and an interval
// Med time by name is as it was. On a fixed day in the past, the clock pinned
// late. All data is fictional.

const LA = "America/Los_Angeles";
const DAY = addDays(dayInZone(new Date(), LA), -5);
const at = (time: string, day = DAY) => zonedInstant(day, time, LA).toISOString();
const NOW = new Date(at("23:00", addDays(DAY, 2)));
const PRN: PassTiming = { type: "asNeeded", maxPerDay: 4, minMinutes: 240 };

const world = async () => {
  const { u, group } = await createWorld();
  const pass = async (name: string, time: string, timing: PassTiming) =>
    ok(await medicationPassService.create(u.owner.ctx, { groupId: group.id, name, time, timing }))!;
  const kit = await pass("Comfort kit", "08:00", PRN);
  const empty = await pass("Night kit", "21:00", PRN);
  const comfort = await pass("Comfort", "10:00", {
    type: "interval",
    everyMinutes: 240,
    from: "due",
    startsAt: at("10:00"),
  });
  const added = at("09:00", addDays(DAY, -10));
  const names = new Map<string, string>();
  const add = async (name: string, passId: string, status?: "discontinued") => {
    const medication = ok(
      await medicationService.create(
        u.caretaker.ctx,
        { groupId: group.id, name, schedule: { type: "scheduled", slots: [{ passId }] } },
        { changedAt: added },
      ),
    )!;
    if (status)
      await getDb()
        .update(medicationSchema)
        .set({ status, stoppedOn: DAY, stopReason: "other" })
        .where(eq(medicationSchema.id, medication.id));
    names.set(medication.id, name);
  };
  await add("Morphine", kit.id);
  await add("Senna", kit.id);
  await add("Lorazepam", empty.id, "discontinued");
  await add("Haloperidol", comfort.id);
  // The rows too: a medication's slots start at its row.
  await getDb()
    .update(medicationSchema)
    .set({ createdAt: added })
    .where(eq(medicationSchema.groupId, group.id));
  const run = (actions: unknown[]) =>
    assistantActionService.run(u.caretaker.ctx, group.id, actions, { via: "Test Claude", now: NOW });
  const give = (passId: string, ...moments: string[]) =>
    run(moments.map((occurredAt) => ({ type: "givePass", passId, occurredAt })));
  /** Each live dose, by medication name and time. */
  const doses = async () =>
    (await getDb().select().from(timelineEntrySchema).where(eq(timelineEntrySchema.groupId, group.id)))
      .filter((e) => e.kind === "dose" && !e.deletedAt)
      .map((e) => {
        const d = e.details as {
          medicationId: string;
          passId: string;
          passLogId: string;
          scheduledFor: string;
        };
        return {
          name: names.get(d.medicationId)!,
          at: timeInZone(new Date(e.occurredAt), LA),
          ...d,
          id: e.id,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.at.localeCompare(b.at));
  return { kit, empty, comfort, run, give, doses };
};

/** A refusal's code, the action it names and its message. */
const refusal = (res: unknown) =>
  isError(res) ? [res.code, res.meta.index, res.message] : ["not refused", null, null];

describe("assistantActionService.run: an as-needed Med time by name", () => {
  it("'gave comfort kit at 3pm' gives each current medication at 15:00 as one round", async () => {
    const w = await world();
    const parsed = parseQuickEntry("gave comfort kit at 3pm", {
      now: new Date(at("16:00")),
      timeZone: LA,
      units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
      medications: [],
      providers: [],
      passes: [{ id: w.kit.id, name: w.kit.name, time: w.kit.time, open: 2, due: false, asNeeded: true }],
      openAt: () => 2,
    });
    const reading = parsed.parts[0]!.readings[0]!;
    expect(reading.warnings.filter((x) => x.blocking)).toEqual([]);
    expect(reading.actions).toEqual([{ type: "givePass", passId: w.kit.id, occurredAt: at("15:00") }]);

    const res = ok(await w.run(reading.actions));
    expect(res.byAction.map((ids) => ids.length)).toEqual([2]);
    const given = await w.doses();
    expect(given.map((d) => [d.name, d.at, d.passId, d.scheduledFor ?? null])).toEqual([
      ["Morphine", "15:00", w.kit.id, null],
      ["Senna", "15:00", w.kit.id, null],
    ]);
    expect(new Set(given.map((d) => d.passLogId)).size).toBe(1);
    // No slot: never the id a slot of the Med time that day would take.
    for (const d of given) expect(d.id).not.toBe(doseSlotId(d.medicationId, DAY, w.kit.id, "given"));

    // A replay writes nothing more, refused as already given, never "at that time" for the time.
    const again = await w.run(reading.actions);
    expect(refusal(again)).toEqual([
      "assistantActionService:nothingLeft",
      0,
      asNeededGivenThen("Comfort kit"),
    ]);
    expect(await w.doses()).toEqual(given);

    // Too soon is only a warning: another round an hour later is given.
    ok(await w.give(w.kit.id, at("16:00")));
    expect((await w.doses()).map((d) => [d.name, d.at])).toEqual([
      ["Morphine", "15:00"],
      ["Morphine", "16:00"],
      ["Senna", "15:00"],
      ["Senna", "16:00"],
    ]);
  });

  it("named twice at one time in one batch is refused at the second, writing nothing (B-1457)", async () => {
    const w = await world();
    expect(refusal(await w.give(w.kit.id, at("15:00"), at("15:00")))).toEqual([
      "assistantActionService:nothingLeft",
      1,
      asNeededGivenThen("Comfort kit"),
    ]);
    expect(await w.doses()).toEqual([]);
  });

  it("given by name in two runs at once at one minute makes one round, the other refused as a repeat (B-1477)", async () => {
    const w = await world();
    const results = await Promise.all([w.give(w.kit.id, at("15:00")), w.give(w.kit.id, at("15:00"))]);

    expect(results.filter((res) => !isError(res))).toHaveLength(1);
    expect(results.filter((res) => isError(res)).map(refusal)).toEqual([
      ["assistantActionService:nothingLeft", 0, asNeededGivenThen("Comfort kit")],
    ]);
    const given = await w.doses();
    expect(given.map((d) => [d.name, d.at])).toEqual([
      ["Morphine", "15:00"],
      ["Senna", "15:00"],
    ]);
    expect(new Set(given.map((d) => d.passLogId)).size).toBe(1);
  });

  it("with no current medication is refused without speaking of an interval", async () => {
    const w = await world();
    const [code, index, message] = refusal(await w.give(w.empty.id, at("15:00")));
    expect([code, index, message]).toEqual([
      "assistantActionService:passEmpty",
      0,
      "Night kit has no medications.",
    ]);
    expect(message).not.toMatch(/interval|every|at that time/i);
    expect(await w.doses()).toEqual([]);
  });

  it("an interval Med time by name is as it was: its round near the time, once", async () => {
    const w = await world();
    ok(await w.give(w.comfort.id, at("10:05")));
    expect((await w.doses()).map((d) => [d.name, d.at, d.scheduledFor])).toEqual([
      ["Haloperidol", "10:05", "10:00"],
    ]);
    expect(refusal(await w.give(w.comfort.id, at("10:10")))).toEqual([
      "assistantActionService:nothingLeft",
      0,
      nothingAtThatTime("Comfort"),
    ]);
    expect(refusal(await w.give(w.comfort.id, at("12:00")))).toEqual([
      "assistantActionService:nothingLeft",
      0,
      nothingAtThatTime("Comfort"),
    ]);
  });
});
