import type { TimelineEntryCreateInput, Tx } from "../db";
import type { WorldUser } from "../../test/fixtures";

import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, createWorld, newYDoc, ok, typeParagraph } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  appointmentSeriesSchema,
  calendarSyncJobSchema,
  careGroupMemberSchema,
  careGroupSchema,
  carePeriodSchema,
  googleCalendarConnectionSchema,
  medicationPassSchema,
  medicationSchema,
  noteDocumentSchema,
  noteUpdateSchema,
  providerSchema,
  recipientAllergySchema,
  recipientConditionSchema,
  timelineEntrySchema,
  userSchema,
} from "../db/schema";
import { isError } from "../errors";
import {
  accountDeletionService,
  appointmentSeriesService,
  carePeriodService,
  medicationPassService,
  medicationService,
  noteDocumentService,
  providerService,
  recipientAllergyService,
  recipientConditionService,
  recordsDeletionService,
  timelineEntryService,
} from ".";

// Every name, word and reading is made up.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");
const AT = "2026-03-02T12:00:00.000Z";
const ZONE = "America/Los_Angeles";
// Long before any other test's series, so the top-up reads these first.
const SERIES_AT = new Date("2026-03-02T18:00:00.000Z");
const TOP_UP_AT = new Date("2026-03-16T18:00:00.000Z");

const deleteEntriesOf = async (who: WorldUser) =>
  ok(await withTransaction((tx) => recordsDeletionService.deleteEntriesOf(tx, { userId: who.user.id })));

/** Their membership gone, their records staying. */
const leave = (who: WorldUser, groupId: string) =>
  getDb()
    .delete(careGroupMemberSchema)
    .where(and(eq(careGroupMemberSchema.groupId, groupId), eq(careGroupMemberSchema.userId, who.user.id)));

const rowOf = async (id: string) =>
  (await getDb().select().from(timelineEntrySchema).where(eq(timelineEntrySchema.id, id)))[0]!;
const rowsIn = (groupId: string) =>
  getDb()
    .select()
    .from(timelineEntrySchema)
    .where(eq(timelineEntrySchema.groupId, groupId))
    .orderBy(timelineEntrySchema.id);
const documentOf = async (id: string) =>
  (await getDb().select().from(noteDocumentSchema).where(eq(noteDocumentSchema.id, id)))[0]!;

/** The shared lists of a group, as they are in the database. */
const listsOf = (groupId: string) =>
  Promise.all(
    [
      medicationSchema,
      medicationPassSchema,
      providerSchema,
      recipientConditionSchema,
      recipientAllergySchema,
      carePeriodSchema,
      appointmentSeriesSchema,
    ].map((table) => getDb().select().from(table).where(eq(table.groupId, groupId)).orderBy(table.id)),
  );

const add = async (who: WorldUser, groupId: string, input: Partial<TimelineEntryCreateInput>) =>
  ok(
    await timelineEntryService.create(who.ctx, {
      groupId,
      title: null,
      occurredAt: AT,
      timeZone: ZONE,
      ...input,
    } as TimelineEntryCreateInput),
  )!;

const addMedication = async (who: WorldUser, groupId: string, name: string, passId?: string) =>
  ok(
    await medicationService.create(who.ctx, {
      groupId,
      name,
      schedule: { type: "scheduled", slots: [passId ? { passId } : { time: "09:00" }] },
    }),
  )!;

/** Words typed into an entry's live note. */
const write = async (who: WorldUser, groupId: string, documentId: string, words: string) => {
  ok(await noteDocumentService.create(who.ctx, { id: documentId, groupId }));
  const data = typeParagraph(newYDoc(), words);
  ok(await noteDocumentService.appendUpdate(who.ctx, { id: randomUUID(), groupId, documentId, data }));
};

/** One entry of each kind a member logs, and a live note with words in it. */
const logEach = async (who: WorldUser, groupId: string, medicationId: string) => {
  const note = await add(who, groupId, { kind: "note", title: "Slept well" });
  await write(who, groupId, note.id, "Woke once, at six");
  const event = await add(who, groupId, { kind: "event", title: "Foot check", place: "Example Clinic" });
  const dose = await add(who, groupId, {
    kind: "dose",
    details: { medicationId, status: "given", amount: "1 tablet" },
  });
  const vital = await add(who, groupId, {
    kind: "vital",
    details: { readings: [{ type: "heartRate", value: 72 }] },
  });
  const symptom = await add(who, groupId, { kind: "symptom", details: { name: "Knee pain", severity: 3 } });
  const labResults = await add(who, groupId, { kind: "labResults", title: "Yearly blood test" });
  const paperwork = await add(who, groupId, {
    kind: "paperwork",
    title: "Discharge papers",
    details: { summary: "Home after two nights." },
  });
  return { note, event, dose, vital, symptom, labResults, paperwork };
};

const addSeries = async (who: WorldUser, groupId: string) =>
  ok(
    await appointmentSeriesService.create(
      who.ctx,
      {
        groupId,
        kind: "event",
        rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO",
        startsOn: "2026-03-02",
        startTime: "06:00",
        timeZone: ZONE,
        title: "Dialysis",
        place: "2nd floor",
        toppedUpThrough: null,
      },
      { now: SERIES_AT },
    ),
  );
const visitsOf = (seriesId: string) =>
  getDb()
    .select()
    .from(timelineEntrySchema)
    .where(eq(timelineEntrySchema.seriesId, seriesId))
    .orderBy(timelineEntrySchema.seriesDay);

const GONE = { deletedAt: expect.any(String) as string, title: null, body: null, place: null };

describe("deleteEntriesOf", () => {
  it("deletes and scrubs what they logged, in every group, one they left too", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const me = w.u.caretaker;
    const { group: second } = await createGroup(await createUser("rd-owner"), [
      { user: me.user, role: "caretaker" },
    ]);
    const made: (Awaited<ReturnType<typeof logEach>> & { medicationId: string })[] = [];
    for (const groupId of [w.groupId, second.id]) {
      const medication = await addMedication(me, groupId, "Metformin");
      made.push({ ...(await logEach(me, groupId, medication.id)), medicationId: medication.id });
    }
    await leave(me, second.id);

    expect(await deleteEntriesOf(me)).toBe(14);

    for (const { note, event, dose, vital, symptom, labResults, paperwork, medicationId } of made) {
      for (const entry of [note, event, dose, vital, symptom, labResults, paperwork])
        expect(await rowOf(entry.id)).toMatchObject({ ...GONE, updatedBy: SYSTEM_USER.id });
      // Compared whole: a pattern could match a random id. A dose keeps what a schedule's history needs.
      expect((await rowOf(vital.id)).details).toBeNull();
      expect((await rowOf(symptom.id)).details).toBeNull();
      expect((await rowOf(dose.id)).details).toEqual({ medicationId, status: "given" });
      const document = await documentOf(note.id);
      expect(document).toMatchObject({ text: "", snapshot: null });
      expect(await getDb().$count(noteUpdateSchema, eq(noteUpdateSchema.documentId, note.id))).toBe(0);
    }
    // Nothing is left to delete.
    expect(await deleteEntriesOf(me)).toBe(0);
  });

  it("deletes the visits of their series, also the top-up's, and no other member's", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const me = w.u.caretaker;
    const mine = await addSeries(me, w.groupId);
    const theirs = await addSeries(w.u.owner, w.groupId);
    const ids = [mine.id, theirs.id];
    const atCreation = await visitsOf(mine.id);
    ok(await appointmentSeriesService.topUp(TOP_UP_AT, { limit: 100 }));
    const toppedUp = (await visitsOf(mine.id)).slice(atCreation.length);
    const visit = await add(w.u.owner, w.groupId, {
      kind: "event",
      title: "Dialysis, moved",
      seriesId: mine.id,
      seriesDay: "2026-12-07",
      occurredAt: "2026-12-07T14:00:00.000Z",
    });
    expect(new Set(atCreation.map((v) => v.createdBy))).toEqual(new Set([me.user.id]));
    expect(toppedUp.length).toBeGreaterThan(0);
    expect(new Set(toppedUp.map((v) => v.createdBy))).toEqual(new Set([SYSTEM_USER.id]));
    const others = await visitsOf(theirs.id);
    expect(new Set(others.map((v) => v.createdBy))).toEqual(new Set([w.u.owner.user.id, SYSTEM_USER.id]));
    const kept = await rowOf(visit.id);
    const lists = await listsOf(w.groupId);

    expect(await deleteEntriesOf(me)).toBe(atCreation.length + toppedUp.length);

    for (const { id } of [...atCreation, ...toppedUp]) expect(await rowOf(id)).toMatchObject(GONE);
    expect(await rowOf(visit.id)).toEqual(kept);
    expect(await visitsOf(theirs.id)).toEqual(others);
    expect(await listsOf(w.groupId)).toEqual(lists);
    await getDb()
      .update(appointmentSeriesSchema)
      .set({ deletedAt: new Date().toISOString() })
      .where(inArray(appointmentSeriesSchema.id, ids));
  });

  it("deletes the top-up's visits of a series of theirs that was deleted, in a group they left", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const me = w.u.caretaker;
    const series = await addSeries(me, w.groupId);
    const before = (await visitsOf(series.id)).length;
    ok(await appointmentSeriesService.topUp(TOP_UP_AT, { limit: 100 }));
    const toppedUp = (await visitsOf(series.id)).slice(before);
    ok(await deleteEntriesOf(me));
    // Back as the system's, the only records of theirs left, with the series gone.
    const [visit] = toppedUp;
    await getDb()
      .update(timelineEntrySchema)
      .set({ deletedAt: null, title: "Dialysis" })
      .where(eq(timelineEntrySchema.id, visit!.id));
    await getDb()
      .update(appointmentSeriesSchema)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(appointmentSeriesSchema.id, series.id));
    await leave(me, w.groupId);

    expect(await deleteEntriesOf(me)).toBe(1);
    expect(await rowOf(visit!.id)).toMatchObject(GONE);
  });

  it("leaves the change entries, the shared lists, others' rows and deleted ones", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const me = w.u.caretaker;
    const pass = ok(
      await medicationPassService.create(me.ctx, { groupId: w.groupId, name: "Noon", time: "12:00" }),
    );
    const medication = await addMedication(me, w.groupId, "Metformin", pass!.id);
    ok(await medicationPassService.update(me.ctx, pass!.id, { time: "12:30" }));
    ok(await recipientConditionService.create(me.ctx, { groupId: w.groupId, name: "Type 2 diabetes" }));
    ok(await recipientAllergyService.create(me.ctx, { groupId: w.groupId, substance: "Penicillin" }));
    ok(
      await providerService.create(me.ctx, { groupId: w.groupId, type: "practice", name: "Example Clinic" }),
    );
    ok(
      await carePeriodService.create(me.ctx, {
        groupId: w.groupId,
        type: "hospital",
        startedAt: AT,
      }),
    );
    const theirs = Object.values(await logEach(w.u.owner, w.groupId, medication.id));
    const deleted = await add(me, w.groupId, { kind: "event", title: "Cancelled" });
    ok(await timelineEntryService.remove(w.u.owner.ctx, deleted.id));
    // A live note of the owner's that they wrote in.
    const note = theirs.find((entry) => entry.kind === "note")!;
    await write(me, w.groupId, note.id, "Ate a little at noon");
    const before = await rowsIn(w.groupId);
    const changes = before.filter((entry) => entry.kind.endsWith("Change"));
    const kinds = changes.map((entry) => [
      entry.kind,
      (entry.details as { change: string }).change,
      entry.createdBy,
    ]);
    const by = me.user.id;
    expect(kinds).toEqual(
      expect.arrayContaining([
        ["medicationChange", "passMoved", by],
        ["conditionChange", "added", by],
      ]),
    );
    expect(kinds).toEqual(
      expect.arrayContaining([["medicationChange", expect.not.stringMatching("passMoved"), by]]),
    );
    const lists = await listsOf(w.groupId);
    expect(lists.slice(0, 6).every((list) => list.some((row) => row.createdBy === by))).toBe(true);
    const document = await documentOf(note.id);

    expect(await deleteEntriesOf(me)).toBe(0);

    expect(await rowsIn(w.groupId)).toEqual(before);
    expect(await listsOf(w.groupId)).toEqual(lists);
    expect(await documentOf(note.id)).toEqual(document);
    const written = and(eq(noteUpdateSchema.documentId, note.id), eq(noteUpdateSchema.createdBy, by));
    expect(await getDb().$count(noteUpdateSchema, written)).toBe(1);
  });

  it("queues a calendar push for a removed event", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const jobs = () =>
      getDb().select().from(calendarSyncJobSchema).where(eq(calendarSyncJobSchema.groupId, w.groupId));
    await add(w.u.caretaker, w.groupId, { kind: "event", title: "Foot check" });
    await getDb().insert(googleCalendarConnectionSchema).values({
      userId: w.u.owner.user.id,
      groupId: w.groupId,
      calendarId: "calendar-example",
      calendarName: "Caretook: Edith Example",
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
    });
    expect(await jobs()).toEqual([]);

    expect(await deleteEntriesOf(w.u.caretaker)).toBe(1);

    expect((await jobs()).map((job) => job.reason)).toEqual(["entry"]);
  });
});

describe("the locks", () => {
  /** A group they're in, one they left with an entry of theirs still there, and one of nobody's they know. */
  const setup = async () => {
    const me = await createUser("rd-locked");
    const groups = [];
    for (const label of ["in", "left", "other"]) {
      const { group } = await createGroup(
        await createUser(`rd-${label}`),
        label === "other" ? [] : [{ user: me.user, role: "caretaker" as const }],
      );
      groups.push(group.id);
    }
    const [inside, left, other] = groups as [string, string, string];
    await add(me, left, { kind: "note", title: "Slept well" });
    await leave(me, left);
    return { me, inside, left, other };
  };

  /** Run `lock` in a transaction: its answer, and what another connection still can insert under. */
  const free = async (ids: string[], userId: string, lock: (tx: Tx) => Promise<unknown>) =>
    getDb().transaction(async (tx) => {
      const res = await lock(tx);
      const other = getDb();
      return other.transaction(async (second) => {
        const groups = await second
          .select({ id: careGroupSchema.id })
          .from(careGroupSchema)
          .where(inArray(careGroupSchema.id, ids))
          .for("key share", { skipLocked: true });
        const accounts = await second
          .select({ id: userSchema.id })
          .from(userSchema)
          .where(eq(userSchema.id, userId))
          .for("key share", { skipLocked: true });
        const members = await second
          .select({ id: careGroupMemberSchema.id })
          .from(careGroupMemberSchema)
          .where(eq(careGroupMemberSchema.userId, userId))
          .for("key share", { skipLocked: true });
        return {
          res,
          groups: groups.map(({ id }) => id),
          accounts: accounts.length,
          members: members.length,
        };
      });
    });

  it("lockForDeletion holds the account, its groups, the one they left and the memberships", async () => {
    const { me, inside, left, other } = await setup();
    const lock = (tx: Tx) => accountDeletionService.lockForDeletion(me.user.id, tx);
    expect(await free([inside, left, other], me.user.id, lock)).toEqual({
      res: expect.objectContaining({ id: me.user.id, email: me.user.email }) as unknown,
      groups: [other],
      accounts: 0,
      members: 0,
    });
  });

  it("lockRecordGroups holds the groups alone", async () => {
    const { me, inside, left, other } = await setup();
    const lock = (tx: Tx) => accountDeletionService.lockRecordGroups(me.user.id, tx);
    expect(await free([inside, left, other], me.user.id, lock)).toEqual({
      res: null,
      groups: [other],
      accounts: 1,
      members: 1,
    });
  });

  it("lockForDeletion refuses an account that's gone; lockRecordGroups needs none", async () => {
    const id = randomUUID();
    const run = (lock: (userId: string, tx: Tx) => Promise<unknown>) => withTransaction((tx) => lock(id, tx));
    expect(codeOf(await run(accountDeletionService.lockForDeletion))).toBe("accountDeletionService:notFound");
    expect(await run(accountDeletionService.lockRecordGroups)).toBeNull();
  });
});
