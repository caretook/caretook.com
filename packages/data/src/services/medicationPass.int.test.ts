import type { MedicationCreateInput, PassMovedDetails, PassTiming } from "../db";

import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createGroup, createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import {
  careRecipientSchema,
  medicationPassSchema,
  medicationSchema,
  passMovedId,
  timelineEntrySchema,
} from "../db/schema";
import { isError } from "../errors";
import { medicationPassService, medicationService, recipientAllergyService } from ".";

// Medication passes: names, the cap, retimes with
// their timeline entry, deletes that turn passes into times, permissions, and
// the recipient's allergies. Every test builds its own group and users.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const { u, group, recipient } = await createWorld({
    members: ["caretaker", "viewer"],
    extras: ["outsider", "staff"],
  });
  const passes = async (includeDeleted = false) =>
    ok(await medicationPassService.list(u.viewer.ctx, { groupId: group.id, includeDeleted })).data;
  const [morning, evening] = await passes();
  if (!morning || !evening) throw new Error("no default passes");
  const addMedication = async (overrides: Partial<MedicationCreateInput> = {}) => {
    const medication = ok(
      await medicationService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Metformin",
        strength: "500 mg",
        schedule: { type: "scheduled", slots: [{ passId: morning.id }, { passId: evening.id }] },
        ...overrides,
      }),
    );
    if (!medication) throw new Error("medication not readable");
    return medication;
  };
  const scheduleOf = async (id: string) => {
    const [row] = await getDb().select().from(medicationSchema).where(eq(medicationSchema.id, id));
    return row?.schedule;
  };
  const changeEntries = async () =>
    getDb()
      .select()
      .from(timelineEntrySchema)
      .where(
        and(eq(timelineEntrySchema.groupId, group.id), eq(timelineEntrySchema.kind, "medicationChange")),
      );
  return { u, group, recipient, passes, morning, evening, addMedication, scheduleOf, changeEntries };
};

describe("medicationPassService", () => {
  it("starts every group with Morning and Evening, in order", async () => {
    const { passes } = await setup();
    expect((await passes()).map((p) => [p.name, p.time, p.sortOrder])).toEqual([
      ["Morning", "08:00", 0],
      ["Evening", "20:00", 1],
    ]);
  });

  it("lets writers add a pass at the end, with a free name, up to eight", async () => {
    const { u, group, passes } = await setup();
    const noon = ok(
      await medicationPassService.create(u.caretaker.ctx, { groupId: group.id, name: "Noon", time: "12:00" }),
    );
    expect(noon).toMatchObject({ name: "Noon", time: "12:00", sortOrder: 2, createdBy: u.caretaker.user.id });

    expect(
      codeOf(
        await medicationPassService.create(u.owner.ctx, {
          groupId: group.id,
          name: " MORNING ",
          time: "07:00",
        }),
      ),
    ).toBe("medicationPassService:nameTaken");
    for (const bad of [
      { name: "", time: "07:00" },
      { name: "Early", time: "7am" },
    ])
      expect(codeOf(await medicationPassService.create(u.owner.ctx, { groupId: group.id, ...bad }))).toBe(
        "medicationPassService:invalid",
      );

    for (const i of [1, 2, 3, 4, 5])
      ok(
        await medicationPassService.create(u.owner.ctx, {
          groupId: group.id,
          name: `Extra ${i}`,
          time: "15:00",
        }),
      );
    expect(await passes()).toHaveLength(8);
    expect(
      codeOf(
        await medicationPassService.create(u.owner.ctx, { groupId: group.id, name: "Ninth", time: "23:00" }),
      ),
    ).toBe("medicationPassService:tooMany");

    // A deleted pass frees its name and its place.
    ok(await medicationPassService.remove(u.owner.ctx, noon!.id));
    ok(await medicationPassService.create(u.owner.ctx, { groupId: group.id, name: "noon", time: "12:30" }));
  });

  it("refuses viewers, outsiders and staff", async () => {
    const { u, group, morning } = await setup();
    for (const who of [u.viewer, u.outsider, u.staff]) {
      expect(
        codeOf(
          await medicationPassService.create(who.ctx, { groupId: group.id, name: "Noon", time: "12:00" }),
        ),
      ).not.toBe("ok");
      expect(codeOf(await medicationPassService.update(who.ctx, morning.id, { name: "Breakfast" }))).not.toBe(
        "ok",
      );
      expect(codeOf(await medicationPassService.remove(who.ctx, morning.id))).not.toBe("ok");
    }
    expect(codeOf(await medicationPassService.list(u.outsider.ctx, { groupId: group.id }))).toBe("ok");
    expect(ok(await medicationPassService.list(u.outsider.ctx, { groupId: group.id })).data).toEqual([]);
  });

  it("renames without an entry, and keeps names unique", async () => {
    const { u, morning, changeEntries } = await setup();
    const before = (await changeEntries()).length;
    expect(
      ok(await medicationPassService.update(u.caretaker.ctx, morning.id, { name: "Breakfast" })),
    ).toMatchObject({
      name: "Breakfast",
      time: "08:00",
    });
    expect(codeOf(await medicationPassService.update(u.caretaker.ctx, morning.id, { name: "evening" }))).toBe(
      "medicationPassService:nameTaken",
    );
    expect(await changeEntries()).toHaveLength(before);
  });

  it("retimes a pass with one passMoved entry naming its current medications, once per save", async () => {
    const { u, group, recipient, morning, addMedication, changeEntries } = await setup();
    const metformin = await addMedication();
    const stopped = await addMedication({ name: "Old one" });
    ok(
      await medicationService.update(u.caretaker.ctx, stopped.id, {
        status: "completed",
        stoppedOn: "2026-11-01",
      }),
    );
    await addMedication({ name: "Other", schedule: { type: "scheduled", slots: [{ time: "09:00" }] } });

    const at = "2026-11-18T09:00:00.000000Z";
    const moved = ok(
      await medicationPassService.update(u.caretaker.ctx, morning.id, { time: "08:30" }, { changedAt: at }),
    );
    expect(moved).toMatchObject({ time: "08:30" });
    // Replayed (the same upload again): no second entry.
    ok(await medicationPassService.update(u.caretaker.ctx, morning.id, { time: "08:30" }, { changedAt: at }));

    const entries = (await changeEntries()).filter(
      (e) => (e.details as PassMovedDetails).change === "passMoved",
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: passMovedId(morning.id, at),
      groupId: group.id,
      recipientId: recipient.id,
      timeZone: "America/Los_Angeles",
      createdBy: u.caretaker.user.id,
      details: {
        change: "passMoved",
        passId: morning.id,
        passName: "Morning",
        beforeTime: "08:00",
        afterTime: "08:30",
        medicationIds: [metformin.id],
      },
    });
    expect(new Date(entries[0]!.occurredAt).toISOString()).toBe("2026-11-18T09:00:00.000Z");
  });

  it("lists passes by time, then name, whatever their sort orders say", async () => {
    const { u, group, morning, evening, passes } = await setup();
    ok(await medicationPassService.update(u.caretaker.ctx, evening.id, { sortOrder: 0 }));
    ok(await medicationPassService.update(u.caretaker.ctx, morning.id, { sortOrder: 5 }));
    ok(
      await medicationPassService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Breakfast",
        time: "08:00",
        sortOrder: 9,
      }),
    );
    expect((await passes()).map((p) => p.name)).toEqual(["Breakfast", "Morning", "Evening"]);
  });

  it("deletes a pass, turning it into a time in every schedule (amounts kept), with no change entries", async () => {
    const { u, morning, evening, addMedication, scheduleOf, changeEntries, passes } = await setup();
    const split = await addMedication({
      schedule: {
        type: "scheduled",
        slots: [{ passId: morning.id, amount: "1000 mg" }, { passId: evening.id }],
      },
    });
    const stopped = await addMedication({
      name: "Old one",
      schedule: { type: "scheduled", slots: [{ passId: morning.id }] },
    });
    ok(
      await medicationService.update(u.caretaker.ctx, stopped.id, {
        status: "completed",
        stoppedOn: "2026-11-01",
      }),
    );
    const before = (await changeEntries()).length;

    ok(await medicationPassService.remove(u.caretaker.ctx, morning.id));
    expect((await passes()).map((p) => p.name)).toEqual(["Evening"]);
    expect(await scheduleOf(split.id)).toEqual({
      type: "scheduled",
      slots: [{ passId: evening.id }, { time: "08:00", amount: "1000 mg" }],
    });
    expect(await scheduleOf(stopped.id)).toEqual({ type: "scheduled", slots: [{ time: "08:00" }] });
    expect(await changeEntries()).toHaveLength(before);
    expect(codeOf(await medicationPassService.remove(u.caretaker.ctx, morning.id))).toBe(
      "medicationPassService:notFound",
    );
    expect(codeOf(await medicationPassService.update(u.caretaker.ctx, morning.id, { name: "Back" }))).toBe(
      "medicationPassService:notFound",
    );
  });

  it("upserts a device's pass and refuses another group's id or a moved group", async () => {
    const { u, group, recipient } = await setup();
    const other = await createGroup(u.outsider);
    const id = randomUUID();
    const input = {
      id,
      groupId: group.id,
      recipientId: recipient.id,
      name: "Bedtime",
      time: "21:30",
      sortOrder: 2,
    };
    ok(await medicationPassService.upsert(u.caretaker.ctx, input));
    ok(await medicationPassService.upsert(u.caretaker.ctx, input));
    expect(
      codeOf(await medicationPassService.upsert(u.caretaker.ctx, { ...input, groupId: other.group.id })),
    ).toBe("medicationPassService:immutable");
    const [theirs] = ok(await medicationPassService.list(u.outsider.ctx, { groupId: other.group.id })).data;
    expect(
      codeOf(
        await medicationPassService.upsert(u.caretaker.ctx, { ...input, id: theirs!.id, name: "Mine now" }),
      ),
    ).toBe("permissions:unauthorized");
  });
});

describe("medicationPassService timing", () => {
  const every = (hours: number, startsAt = "2026-11-19T15:30:00.000Z"): NonNullable<PassTiming> => ({
    type: "interval",
    everyMinutes: hours * 60,
    from: "given",
    startsAt,
  });
  const AT = "2026-11-18T09:00:00.000000Z";
  const movedIn = async (w: Awaited<ReturnType<typeof setup>>) =>
    (await w.changeEntries()).filter((e) => (e.details as PassMovedDetails).change === "passMoved");
  const only = (passId: string) => ({ type: "scheduled" as const, slots: [{ passId }] });

  it("saves every 4 hours with one entry carrying both timings; unchanged and replayed saves write none", async () => {
    const w = await setup();
    const { u, morning, addMedication } = w;
    const comfort = await addMedication({ name: "Morphine", schedule: only(morning.id) });
    const save = (timing: PassTiming, changedAt: string) =>
      medicationPassService.update(u.caretaker.ctx, morning.id, { timing }, { changedAt });

    expect(ok(await save(every(4), AT))).toMatchObject({ time: "08:00", timing: every(4) });
    const details = {
      change: "passMoved",
      passId: morning.id,
      passName: "Morning",
      beforeTime: "08:00",
      afterTime: "08:00",
      beforeTiming: null,
      afterTiming: every(4),
      medicationIds: [comfort.id],
    };
    expect(await movedIn(w)).toMatchObject([
      { id: passMovedId(morning.id, AT), createdBy: u.caretaker.user.id, details },
    ]);

    // The same upload again, then the same timing saved later (its moment written with an offset).
    ok(await save(every(4), AT));
    ok(await save(every(4, "2026-11-19T07:30:00-08:00"), "2026-11-18T10:00:00.000000Z"));
    // A rename leaves the timing.
    expect(
      ok(await medicationPassService.update(u.owner.ctx, morning.id, { name: "Comfort" })),
    ).toMatchObject({ name: "Comfort", timing: every(4) });
    expect(await movedIn(w)).toHaveLength(1);

    // To another interval, then back to the clock: an entry each, and a null column.
    ok(await save(every(3), "2026-11-18T11:00:00.000000Z"));
    ok(await save(null, "2026-11-18T12:00:00.000000Z"));
    const timings = (await movedIn(w)).map((e) => {
      const d = e.details as PassMovedDetails;
      return [d.beforeTiming, d.afterTiming];
    });
    expect(timings).toHaveLength(3);
    expect(timings).toEqual(
      expect.arrayContaining([
        [every(4), every(3)],
        [every(3), null],
      ]),
    );
    const clock = await getDb()
      .select({ id: medicationPassSchema.id })
      .from(medicationPassSchema)
      .where(and(eq(medicationPassSchema.id, morning.id), isNull(medicationPassSchema.timing)));
    expect(clock).toHaveLength(1);
  });

  it("replays a device's upload of a new interval pass and its change with one entry", async () => {
    const w = await setup();
    const { u, group, recipient } = w;
    const id = randomUUID();
    const replay = async () => {
      ok(
        await medicationPassService.upsert(
          u.caretaker.ctx,
          {
            id,
            groupId: group.id,
            recipientId: recipient.id,
            name: "Comfort",
            time: "00:00",
            timing: every(6),
          },
          { changedAt: "2026-11-18T08:00:00.000000Z" },
        ),
      );
      ok(await medicationPassService.update(u.caretaker.ctx, id, { timing: every(4) }, { changedAt: AT }));
    };
    await replay();
    // Its first dose's clock time, in the recipient's zone.
    const saved = { time: "07:30", timing: every(4) };
    expect(ok(await medicationPassService.getById(u.viewer.ctx, id))).toMatchObject(saved);
    await replay();
    expect(ok(await medicationPassService.getById(u.viewer.ctx, id))).toMatchObject(saved);
    expect(await movedIn(w)).toMatchObject([
      { id: passMovedId(id, AT), details: { beforeTiming: every(6), afterTiming: every(4) } },
    ]);
  });

  it("refuses an interval while a live medication has another slot, naming them, and writes nothing", async () => {
    const w = await setup();
    const { u, morning, evening, passes, addMedication, scheduleOf } = w;
    const both = { type: "scheduled" as const, slots: [{ passId: morning.id }, { passId: evening.id }] };
    const own = { type: "scheduled" as const, slots: [{ passId: morning.id }, { time: "14:00" }] };
    const metformin = await addMedication({ schedule: both });
    // Read back: pass slots are stored by pass id, so in either order.
    const stored = await scheduleOf(metformin.id);
    const stopped = await addMedication({ name: "Aspirin", schedule: own });
    ok(
      await medicationService.update(u.caretaker.ctx, stopped.id, {
        status: "completed",
        stoppedOn: "2026-11-01",
      }),
    );
    const deleted = await addMedication({ name: "Gone", schedule: both });
    ok(await medicationService.remove(u.caretaker.ctx, deleted.id));
    await addMedication({ name: "Alone", schedule: only(morning.id) });
    await addMedication({ name: "Elsewhere", schedule: only(evening.id) });

    const save = (hours: number, ctx = u.caretaker.ctx) =>
      medicationPassService.update(ctx, morning.id, { name: "Comfort", timing: every(hours) });
    expect(await save(4)).toMatchObject({
      code: "medicationPassService:otherSlots",
      meta: {
        issues: [{ path: "timing", message: expect.stringContaining("Aspirin and Metformin are") as string }],
      },
    });
    // A viewer is refused as one, with no names.
    expect(codeOf(await save(4, u.viewer.ctx))).toBe("permissions:unauthorized");
    expect((await passes()).find((p) => p.id === morning.id)).toMatchObject({
      name: "Morning",
      timing: null,
    });
    expect(await scheduleOf(metformin.id)).toEqual(stored);
    expect(await movedIn(w)).toEqual([]);

    // Out of the other slots, it saves. A slot added since refuses only a change of the interval.
    for (const id of [metformin.id, stopped.id])
      ok(await medicationService.update(u.caretaker.ctx, id, { schedule: only(morning.id) }));
    ok(await save(4));
    ok(await medicationService.update(u.caretaker.ctx, metformin.id, { schedule: both }));
    ok(await save(4));
    expect(codeOf(await save(3))).toBe("medicationPassService:otherSlots");
    ok(await medicationPassService.update(u.caretaker.ctx, morning.id, { timing: null }));
  });

  it("deletes an interval pass, leaving its medication on its own interval with the same rule", async () => {
    const { u, morning, addMedication, scheduleOf, changeEntries } = await setup();
    const plain = await addMedication({ schedule: only(morning.id) });
    const amount = await addMedication({
      name: "Morphine",
      schedule: { type: "scheduled", slots: [{ passId: morning.id, amount: "5 mg" }] },
    });
    ok(await medicationPassService.update(u.caretaker.ctx, morning.id, { timing: every(4) }));
    const before = (await changeEntries()).length;

    ok(await medicationPassService.remove(u.caretaker.ctx, morning.id));
    expect(await scheduleOf(plain.id)).toEqual(every(4));
    expect(await scheduleOf(amount.id)).toEqual({ ...every(4), amount: "5 mg" });
    expect(await changeEntries()).toHaveLength(before);
  });

  const prn = { type: "asNeeded" as const, maxPerDay: 4, minMinutes: 240 };

  it("creates an as-needed pass with its limits at the time given, and refuses a viewer", async () => {
    const { u, group } = await setup();
    const kit = ok(
      await medicationPassService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Comfort kit",
        time: "08:00",
        timing: prn,
      }),
    );
    expect(kit).toMatchObject({ name: "Comfort kit", time: "08:00", timing: prn });
    expect(ok(await medicationPassService.getById(u.viewer.ctx, kit!.id))).toMatchObject({
      time: "08:00",
      timing: prn,
    });

    expect(
      codeOf(
        await medicationPassService.create(u.viewer.ctx, {
          groupId: group.id,
          name: "Viewer's kit",
          time: "08:00",
          timing: prn,
        }),
      ),
    ).not.toBe("ok");
    expect(
      codeOf(await medicationPassService.update(u.viewer.ctx, kit!.id, { timing: { type: "asNeeded" } })),
    ).toBe("permissions:unauthorized");
    expect(ok(await medicationPassService.getById(u.viewer.ctx, kit!.id))).toMatchObject({ timing: prn });
  });

  it("changes every 4 hours to as needed with one entry carrying both timings", async () => {
    const w = await setup();
    const { u, morning, addMedication } = w;
    const comfort = await addMedication({ name: "Morphine", schedule: only(morning.id) });
    ok(
      await medicationPassService.update(
        u.caretaker.ctx,
        morning.id,
        { timing: every(4) },
        { changedAt: AT },
      ),
    );
    const later = "2026-11-18T10:00:00.000000Z";
    const save = () =>
      medicationPassService.update(u.caretaker.ctx, morning.id, { timing: prn }, { changedAt: later });

    expect(ok(await save())).toMatchObject({ timing: prn });
    ok(await save());
    const entries = (await movedIn(w)).filter((e) => e.id === passMovedId(morning.id, later));
    expect(entries).toMatchObject([
      { details: { beforeTiming: every(4), afterTiming: prn, medicationIds: [comfort.id] } },
    ]);
    expect(await movedIn(w)).toHaveLength(2);

    // New limits are a change too; the same ones aren't.
    ok(
      await medicationPassService.update(
        u.caretaker.ctx,
        morning.id,
        { timing: { ...prn, maxPerDay: 3 } },
        { changedAt: "2026-11-18T11:00:00.000000Z" },
      ),
    );
    ok(
      await medicationPassService.update(
        u.caretaker.ctx,
        morning.id,
        { timing: { ...prn, maxPerDay: 3 } },
        { changedAt: "2026-11-18T12:00:00.000000Z" },
      ),
    );
    expect(await movedIn(w)).toHaveLength(3);
  });

  it("refuses as needed while a live medication has a clock slot too, with the as-needed message", async () => {
    const w = await setup();
    const { u, morning, passes, addMedication } = w;
    await addMedication({
      name: "Lorazepam",
      schedule: { type: "scheduled", slots: [{ passId: morning.id }, { time: "14:00" }] },
    });
    expect(await medicationPassService.update(u.caretaker.ctx, morning.id, { timing: prn })).toMatchObject({
      code: "medicationPassService:otherSlots",
      meta: {
        issues: [
          {
            path: "timing",
            message:
              "Lorazepam is also given at set times, so this med time can't be as needed. Take out those times first.",
          },
        ],
      },
    });
    expect((await passes()).find((p) => p.id === morning.id)).toMatchObject({ timing: null });
    expect(await movedIn(w)).toEqual([]);
  });

  it("refuses a malformed timing", async () => {
    const { u, morning } = await setup();
    for (const timing of [
      { ...every(4), everyMinutes: 90 },
      { ...every(4), startsAt: "soon" },
      { ...prn, minMinutes: 90 },
    ])
      expect(codeOf(await medicationPassService.update(u.owner.ctx, morning.id, { timing }))).toBe(
        "medicationPassService:invalid",
      );
    expect(
      codeOf(
        await medicationPassService.create(u.owner.ctx, {
          groupId: morning.groupId,
          name: "Comfort kit",
          time: "08:00",
          timing: { ...prn, minMinutes: 90 },
        }),
      ),
    ).toBe("medicationPassService:invalid");
  });
});

describe("medicationService and passes", () => {
  it("refuses another group's pass, and turns a deleted pass into its time", async () => {
    const { u, group, morning, evening, addMedication } = await setup();
    const other = await createGroup(u.outsider);
    const [theirs] = ok(await medicationPassService.list(u.outsider.ctx, { groupId: other.group.id })).data;
    expect(
      codeOf(
        await medicationService.create(u.caretaker.ctx, {
          groupId: group.id,
          name: "Wrong",
          schedule: { type: "scheduled", slots: [{ passId: theirs!.id }] },
        }),
      ),
    ).toBe("medicationService:badPass");
    expect(
      codeOf(
        await medicationService.create(u.caretaker.ctx, {
          groupId: group.id,
          name: "Unknown",
          schedule: { type: "scheduled", slots: [{ passId: randomUUID() }] },
        }),
      ),
    ).toBe("medicationService:badPass");

    // A device that hadn't seen the delete saves the old pass: it becomes the time.
    const medication = await addMedication({
      schedule: { type: "scheduled", slots: [{ passId: evening.id }] },
    });
    ok(await medicationPassService.remove(u.caretaker.ctx, morning.id));
    const saved = ok(
      await medicationService.update(u.caretaker.ctx, medication.id, {
        schedule: {
          type: "scheduled",
          slots: [{ passId: morning.id, amount: "2 tablets" }, { passId: evening.id }],
        },
      }),
    );
    expect(saved?.schedule).toEqual({
      type: "scheduled",
      slots: [{ passId: evening.id }, { time: "08:00", amount: "2 tablets" }],
    });
  });
});

describe("recipientAllergyService", () => {
  it("lets writers add, edit and remove allergies; adding one clears No known allergies", async () => {
    const { u, group, recipient } = await setup();
    await getDb()
      .update(careRecipientSchema)
      .set({ noKnownAllergiesAt: "2026-11-01T00:00:00.000Z" })
      .where(eq(careRecipientSchema.id, recipient.id));

    const allergy = ok(
      await recipientAllergyService.create(u.caretaker.ctx, {
        groupId: group.id,
        substance: " Penicillin ",
        reaction: "Hives",
        severity: "severe",
      }),
    );
    expect(allergy).toMatchObject({
      substance: "Penicillin",
      reaction: "Hives",
      severity: "severe",
      recipientId: recipient.id,
    });
    const [row] = await getDb().query.careRecipientSchema.findMany({
      where: (t, { eq }) => eq(t.id, recipient.id),
    });
    expect(row?.noKnownAllergiesAt).toBeNull();

    expect(
      ok(await recipientAllergyService.update(u.owner.ctx, allergy!.id, { reaction: "" })),
    ).toMatchObject({
      reaction: null,
      severity: "severe",
    });
    expect(codeOf(await recipientAllergyService.update(u.owner.ctx, allergy!.id, { substance: " " }))).toBe(
      "recipientAllergyService:invalid",
    );
    for (const who of [u.viewer, u.outsider, u.staff]) {
      expect(
        codeOf(await recipientAllergyService.create(who.ctx, { groupId: group.id, substance: "Sulfa" })),
      ).not.toBe("ok");
      expect(codeOf(await recipientAllergyService.remove(who.ctx, allergy!.id))).not.toBe("ok");
    }
    ok(await recipientAllergyService.remove(u.caretaker.ctx, allergy!.id));
    expect(ok(await recipientAllergyService.list(u.viewer.ctx, { groupId: group.id })).data).toEqual([]);
    expect(
      ok(await recipientAllergyService.list(u.viewer.ctx, { groupId: group.id, includeDeleted: true })).data,
    ).toHaveLength(1);
  });
});

describe("recipientAllergyService.setNoKnownAllergies", () => {
  const noKnownOf = async (recipientId: string) => {
    const [row] = await getDb()
      .select()
      .from(careRecipientSchema)
      .where(eq(careRecipientSchema.id, recipientId));
    return row?.noKnownAllergiesAt ?? null;
  };

  it("lets writers record and clear it, refuses others, and refuses it while allergies are on file", async () => {
    const { u, group, recipient } = await setup();
    const at = "2026-11-18T09:00:00.000Z";

    for (const who of [u.viewer, u.outsider, u.staff])
      expect(codeOf(await recipientAllergyService.setNoKnownAllergies(who.ctx, recipient.id, at))).not.toBe(
        "ok",
      );
    expect(await noKnownOf(recipient.id)).toBeNull();

    ok(await recipientAllergyService.setNoKnownAllergies(u.caretaker.ctx, recipient.id, at));
    expect(await noKnownOf(recipient.id)).toMatch(/^2026-11-18/);
    // A replay is fine.
    ok(await recipientAllergyService.setNoKnownAllergies(u.caretaker.ctx, recipient.id, at));
    expect(codeOf(await recipientAllergyService.setNoKnownAllergies(u.owner.ctx, recipient.id, "soon"))).toBe(
      "recipientAllergyService:invalidNoKnown",
    );
    ok(await recipientAllergyService.setNoKnownAllergies(u.owner.ctx, recipient.id, null));
    expect(await noKnownOf(recipient.id)).toBeNull();

    const allergy = ok(
      await recipientAllergyService.create(u.caretaker.ctx, { groupId: group.id, substance: "Sulfa" }),
    );
    expect(codeOf(await recipientAllergyService.setNoKnownAllergies(u.owner.ctx, recipient.id, at))).toBe(
      "recipientAllergyService:hasAllergies",
    );
    // A deleted allergy doesn't count.
    ok(await recipientAllergyService.remove(u.caretaker.ctx, allergy!.id));
    ok(await recipientAllergyService.setNoKnownAllergies(u.owner.ctx, recipient.id, at));
    expect(await noKnownOf(recipient.id)).toMatch(/^2026-11-18/);
  });
});
