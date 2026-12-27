import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { doseSlotIdFor, entryTodoId, passRoundId, REPEAT_NEEDS_DAY_ISSUE, slotIdReach } from "../db/schema";
import { createGroup, createUser, createWorld, ok, typeParagraph } from "../../test/fixtures";
import { getDb } from "../db";
import {
  noteDocumentSchema,
  noteUpdateSchema,
  medicationPassSchema,
  medicationSchema,
  todoSchema,
  timelineEntryProviderSchema,
  timelineEntryTodoSchema,
  timelineEntrySchema,
} from "../db/schema";
import { isError } from "../errors";
import {
  assistantActionService,
  medicationPassService,
  medicationService,
  noteDocumentService,
  providerService,
  recipientConditionService,
  todoService,
  timelineEntryService,
} from ".";
import { addDays, FUTURE_DATE_MESSAGE } from "../domain/core/entryTiming";
import { buildNoteDoc } from "../domain/live-notes/noteYjs";
import { dayInZone, timeInZone, zonedInstant } from "../domain/core/zonedDay";

// The server's assistant runner: each action writes what
// quick entry's device runner writes, a refused action writes nothing and
// names its index, only writers may run a batch, and `via` is stored. Every
// test builds its own group and users. All data is fictional.

const VIA = "Test Claude";
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const inHours = (hours: number) => new Date(Date.now() + hours * 60 * 60_000).toISOString();

const setup = async () => {
  const { u, group, recipient } = await createWorld({ extras: ["outsider"] });
  const [morning, evening] = ok(await medicationPassService.list(u.owner.ctx, { groupId: group.id })).data;
  if (!morning || !evening) throw new Error("no default passes");
  // Started days ago, so both passes' slots are on today's schedule at any hour the tests run.
  const addMedication = async (name: string, changedAt = minutesAgo(3 * 24 * 60)) =>
    ok(
      await medicationService.create(
        u.caretaker.ctx,
        {
          groupId: group.id,
          name,
          strength: "500 mg",
          schedule: { type: "scheduled", slots: [{ passId: morning.id }, { passId: evening.id }] },
        },
        { changedAt },
      ),
    )!;
  const provider = ok(
    await providerService.create(u.caretaker.ctx, {
      groupId: group.id,
      type: "clinician",
      name: "Dr. Example",
    }),
  )!;
  const run = (who: keyof typeof u, actions: unknown[]) =>
    assistantActionService.run(u[who].ctx, group.id, actions, { via: VIA });
  // Read by id: Postgres promises no order without one, and tests compare whole reads.
  const entriesOf = async () =>
    getDb()
      .select()
      .from(timelineEntrySchema)
      .where(eq(timelineEntrySchema.groupId, group.id))
      .orderBy(asc(timelineEntrySchema.id));
  const todosOf = async () =>
    getDb().select().from(todoSchema).where(eq(todoSchema.groupId, group.id)).orderBy(asc(todoSchema.id));
  return { u, group, recipient, morning, evening, addMedication, provider, run, entriesOf, todosOf };
};

const refusal = (res: unknown) => {
  if (!isError(res)) throw new Error(`expected a refusal, got ${JSON.stringify(res)}`);
  return { code: res.code, index: res.meta.index, issues: res.meta.issues };
};

describe("assistantActionService.run", () => {
  it("givePass leaves out a medication added after the pass's time that day", async () => {
    const { recipient, morning, addMedication, run, entriesOf } = await setup();
    const zone = recipient.timeZone ?? "UTC";
    const day = addDays(dayInZone(new Date(), zone), -5);
    const addedAt = zonedInstant(day, "14:59", zone);
    const earlier = await addMedication(
      "Metformin",
      zonedInstant(addDays(day, -5), "07:00", zone).toISOString(),
    );
    const late = await addMedication("Lisinopril", addedAt.toISOString());
    const stamp = async (id: string, createdAt: Date) =>
      getDb()
        .update(medicationSchema)
        .set({ createdAt: createdAt.toISOString() })
        .where(eq(medicationSchema.id, id));
    await stamp(earlier.id, zonedInstant(addDays(day, -5), "07:00", zone));
    await stamp(late.id, addedAt);

    ok(
      await run("caretaker", [
        { type: "givePass", passId: morning.id, occurredAt: zonedInstant(day, "15:00", zone).toISOString() },
      ]),
    );
    const given = (await entriesOf()).filter((e) => e.kind === "dose" && !e.deletedAt);
    expect(given.map((e) => (e.details as { medicationId: string }).medicationId)).toEqual([earlier.id]);
  });

  it("writes each action as quick entry would, carrying via", async () => {
    const { u, group, recipient, evening, addMedication, provider, entriesOf, todosOf } = await setup();
    const metformin = await addMedication("Metformin");
    const lisinopril = await addMedication("Lisinopril");
    const before = (await entriesOf()).length;
    // Yesterday, five minutes into the evening round: the dose logged first is for it.
    const zone = recipient.timeZone ?? "UTC";
    const now = zonedInstant(addDays(dayInZone(new Date(), zone), -1), "20:05", zone);
    await getDb()
      .update(medicationSchema)
      .set({ createdAt: minutesAgo(3 * 24 * 60) })
      .where(eq(medicationSchema.groupId, group.id));
    const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
    const run = (actions: unknown[]) =>
      assistantActionService.run(u.caretaker.ctx, group.id, actions, { via: VIA, now });

    const res = ok(
      await run([
        {
          type: "logVital",
          readings: [{ type: "bloodPressure", systolic: 130, diastolic: 85 }],
          occurredAt: ago(5),
        },
        {
          type: "logSymptom",
          name: "Headache",
          severity: 4,
          note: "After lunch",
          occurredAt: ago(10),
        },
        {
          type: "logDose",
          medicationId: metformin.id,
          status: "given",
          amount: "1 tablet",
          occurredAt: ago(1),
        },
        { type: "givePass", passId: evening.id, occurredAt: ago(0) },
        {
          type: "addNote",
          title: "Walk",
          text: "A short walk around the block.",
          occurredAt: ago(30),
        },
        {
          type: "addEvent",
          title: "Cardiology follow-up",
          occurredAt: inHours(48),
          place: "Clinic B",
          providerIds: [provider.id],
          timeZone: "America/Los_Angeles",
        },
        {
          type: "addTodo",
          title: "Pick up prescription",
          assigneeId: u.caretaker.user.id,
          dueOn: "2026-12-01",
        },
      ]),
    );
    expect(res.byAction.map((ids) => ids.length)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(res.ids).toEqual(res.byAction.flat());

    const entries = await entriesOf();
    expect(entries.length - before).toBe(6);
    const byId = new Map(entries.map((e) => [e.id, e]));
    const [[vital], [symptom], [dose], passDoses, [note], [event], [todoId]] = res.byAction as [
      [string],
      [string],
      [string],
      string[],
      [string],
      [string],
      [string],
    ];
    for (const id of res.ids.filter((id) => id !== todoId)) {
      expect(byId.get(id)).toMatchObject({
        via: VIA,
        createdBy: u.caretaker.user.id,
        recipientId: recipient.id,
        deletedAt: null,
      });
    }
    expect(byId.get(vital)).toMatchObject({
      kind: "vital",
      timeZone: "America/Los_Angeles",
      details: { readings: [{ type: "bloodPressure", systolic: 130, diastolic: 85 }] },
    });
    expect(byId.get(symptom)).toMatchObject({
      kind: "symptom",
      body: "After lunch",
      details: { name: "Headache", severity: 4 },
    });
    expect(byId.get(dose)).toMatchObject({
      kind: "dose",
      details: { medicationId: metformin.id, status: "given", amount: "1 tablet" },
    });

    // Given all: one dose per open slot of the pass, so not the one just logged.
    const given = passDoses.map((id) => byId.get(id)!);
    expect(given.map((d) => (d.details as { medicationId: string }).medicationId)).toEqual([lisinopril.id]);
    const rounds = new Set(given.map((d) => (d.details as { passLogId: string }).passLogId));
    expect(rounds.size).toBe(1);
    for (const d of given)
      expect(d.details).toMatchObject({ status: "given", passId: evening.id, scheduledFor: evening.time });

    // A note's text is its (compacted) document; an event gets a document and its providers.
    expect(byId.get(note)).toMatchObject({ kind: "note", title: "Walk" });
    expect(ok(await timelineEntryService.getById(u.viewer.ctx, note))?.body).toBe(
      "A short walk around the block.",
    );
    const docs = await getDb()
      .select()
      .from(noteDocumentSchema)
      .where(eq(noteDocumentSchema.groupId, group.id));
    expect(docs.map((d) => d.id).sort()).toEqual([note, event].sort());
    expect(byId.get(event)).toMatchObject({
      kind: "event",
      title: "Cardiology follow-up",
      place: "Clinic B",
    });
    const links = await getDb()
      .select()
      .from(timelineEntryProviderSchema)
      .where(eq(timelineEntryProviderSchema.entryId, event));
    expect(links.map((l) => l.providerId)).toEqual([provider.id]);

    const todos = await todosOf();
    expect(todos).toHaveLength(1);
    expect(todos[0]).toMatchObject({
      id: todoId,
      title: "Pick up prescription",
      assigneeId: u.caretaker.user.id,
      dueOn: "2026-12-01",
      via: VIA,
      createdBy: u.caretaker.user.id,
    });
  });

  describe("a note's or event's title and text", () => {
    /** Run one action and read back its entry, its document's text and its linked providers. */
    const write = async (w: Awaited<ReturnType<typeof setup>>, action: unknown) => {
      const id = ok(await w.run("caretaker", [action])).ids[0]!;
      const entry = (await w.entriesOf()).find((e) => e.id === id);
      const [doc] = await getDb().select().from(noteDocumentSchema).where(eq(noteDocumentSchema.id, id));
      const fragment = buildNoteDoc(doc!.snapshot).getXmlFragment("default").toJSON();
      const links = await getDb()
        .select()
        .from(timelineEntryProviderSchema)
        .where(eq(timelineEntryProviderSchema.entryId, id));
      return { entry, text: doc!.text, fragment, providers: links.map((l) => l.providerId) };
    };
    const event = (extra: object) => ({
      type: "addEvent",
      title: "Dialysis",
      occurredAt: inHours(48),
      timeZone: "America/Los_Angeles",
      ...extra,
    });

    it("an event's text is its document; without one, or with a blank one, it's empty", async () => {
      const w = await setup();
      const text = "Bring the pill box.\nAsk about the new hours.";
      const withText = await write(w, event({ text }));
      expect(withText.entry).toMatchObject({ kind: "event", title: "Dialysis", via: VIA });
      expect(withText.text).toBe(text);
      for (const none of [{}, { text: null }, { text: "  " }]) {
        const empty = await write(w, event({ ...none, providerIds: [w.provider.id] }));
        expect(empty).toMatchObject({ text: "", fragment: "", providers: [w.provider.id] });
      }
    });

    it("an event mentions only a provider its text names, and links every one", async () => {
      const w = await setup();
      const unnamed = await write(w, event({ text: "Bring the list.", providerIds: [w.provider.id] }));
      expect(unnamed).toMatchObject({ text: "Bring the list.", providers: [w.provider.id] });
      expect(unnamed.fragment).not.toContain("<mention");

      const other = ok(
        await providerService.create(w.u.caretaker.ctx, {
          groupId: w.group.id,
          type: "clinician",
          name: "Dr. Sample",
        }),
      )!;
      const text = "Ask @Dr. Example about the list.";
      const named = await write(w, event({ text, providerIds: [w.provider.id, other.id] }));
      expect(named.text).toBe(text);
      expect(named.fragment.match(/<mention/g)).toHaveLength(1);
      expect(named.fragment).toContain(w.provider.id);
      expect(named.providers.sort()).toEqual([w.provider.id, other.id].sort());
    });

    it("a note with a title alone has an empty document and its provider linked", async () => {
      const w = await setup();
      const note = { type: "addNote", occurredAt: minutesAgo(1), providerIds: [w.provider.id] };
      const titled = await write(w, { ...note, title: "Called Dr. Example", text: "" });
      expect(titled.entry).toMatchObject({ kind: "note", title: "Called Dr. Example" });
      expect(titled).toMatchObject({ text: "", fragment: "", providers: [w.provider.id] });
      // With a text, it's mentioned there, at the end.
      const full = await write(w, { ...note, title: "Call", text: "Refill sorted." });
      expect(full).toMatchObject({ text: "Refill sorted. @Dr. Example", providers: [w.provider.id] });
    });

    it("a note with neither, or an unknown key, is refused and writes nothing", async () => {
      const { group, run, entriesOf } = await setup();
      const before = await entriesOf();
      const good = { type: "addNote", title: "Fine", text: "", occurredAt: minutesAgo(1) };
      for (const [bad, path] of [
        [{ ...good, title: undefined }, "text"],
        [{ ...good, title: "  ", text: " " }, "text"],
        [{ ...good, title: null }, "text"],
        [{ ...good, id: randomUUID() }, ""],
      ] as const) {
        expect(refusal(await run("caretaker", [good, bad]))).toMatchObject({
          code: "assistantActionService:invalid",
          index: 1,
          issues: [expect.objectContaining({ path })],
        });
      }
      expect(await entriesOf()).toEqual(before);
      const docs = await getDb()
        .select()
        .from(noteDocumentSchema)
        .where(eq(noteDocumentSchema.groupId, group.id));
      expect(docs).toEqual([]);
    });
  });

  it("refuses a batch with one bad action, writing nothing and naming it", async () => {
    const { u, group, evening, addMedication, run, entriesOf, todosOf } = await setup();
    const metformin = await addMedication("Metformin");
    const stopped = await addMedication("Atenolol");
    ok(
      await medicationService.update(u.caretaker.ctx, stopped.id, {
        status: "completed",
        stoppedOn: "2026-11-01",
      }),
    );
    const noon = ok(
      await medicationPassService.create(u.owner.ctx, { groupId: group.id, name: "Noon", time: "12:00" }),
    )!;
    const before = (await entriesOf()).length;
    const good = { type: "addNote", text: "Fine", occurredAt: minutesAgo(1) };
    const todo = { type: "addTodo", title: "Call the pharmacy" };

    const cases: [unknown, string, unknown?][] = [
      [
        { type: "logDose", medicationId: metformin.id, status: "given", occurredAt: inHours(2) },
        "assistantActionService:invalid",
        [{ path: "occurredAt", message: FUTURE_DATE_MESSAGE }],
      ],
      // Notes are past-only: a note ahead is refused through the service rule.
      [
        { type: "addNote", text: "Call the pharmacy", occurredAt: inHours(2) },
        "assistantActionService:invalid",
        [{ path: "occurredAt", message: FUTURE_DATE_MESSAGE }],
      ],
      [
        { type: "logDose", medicationId: stopped.id, status: "given", occurredAt: minutesAgo(1) },
        "assistantActionService:medicationStopped",
      ],
      [
        { type: "logDose", medicationId: randomUUID(), status: "given", occurredAt: minutesAgo(1) },
        "assistantActionService:medicationGone",
      ],
      [
        {
          type: "addEvent",
          title: "Visit",
          occurredAt: inHours(24),
          providerIds: [randomUUID()],
          timeZone: "America/Los_Angeles",
        },
        "assistantActionService:providerGone",
      ],
      [
        { type: "addNote", text: "Called", occurredAt: minutesAgo(1), providerIds: [randomUUID()] },
        "assistantActionService:providerGone",
      ],
      [
        {
          type: "logVital",
          readings: [{ type: "bloodPressure", systolic: 80, diastolic: 120 }],
          occurredAt: minutesAgo(1),
        },
        "assistantActionService:invalid",
        [expect.objectContaining({ path: "readings.0.diastolic" })],
      ],
      [
        { type: "givePass", passId: randomUUID(), occurredAt: minutesAgo(1) },
        "assistantActionService:passGone",
      ],
      [{ type: "givePass", passId: noon.id, occurredAt: minutesAgo(1) }, "assistantActionService:passEmpty"],
      [{ type: "addTodo", title: "Call", assigneeId: u.outsider.user.id }, "todoService:assigneeNotMember"],
    ];
    for (const [bad, code, issues] of cases) {
      const res = refusal(await run("caretaker", [good, todo, bad]));
      expect(res, JSON.stringify(bad)).toMatchObject({ code, index: 2 });
      if (issues) expect(res.issues).toEqual(issues);
    }
    expect((await entriesOf()).length).toBe(before);
    expect(await todosOf()).toEqual([]);

    // A pass with nothing left: the second Given all in one batch plans from the same state, so
    // it's the next batch that's refused.
    ok(await run("caretaker", [{ type: "givePass", passId: evening.id, occurredAt: minutesAgo(0) }]));
    expect(
      refusal(
        await run("caretaker", [good, { type: "givePass", passId: evening.id, occurredAt: minutesAgo(0) }]),
      ),
    ).toMatchObject({ code: "assistantActionService:nothingLeft", index: 1 });
  });

  it("refuses a deleted condition, another group's and an unknown one, writing nothing", async () => {
    const { u, group, run, entriesOf } = await setup();
    const condition = async (ctx: typeof u.owner.ctx, groupId: string, name: string) =>
      ok(await recipientConditionService.create(ctx, { groupId, name }))!;
    const live = await condition(u.owner.ctx, group.id, "Asthma");
    const deleted = await condition(u.owner.ctx, group.id, "Old");
    ok(await recipientConditionService.remove(u.owner.ctx, deleted.id));
    const elsewhere = await createUser("elsewhere");
    const { group: other } = await createGroup(elsewhere);
    const foreign = await condition(elsewhere.ctx, other.id, "Foreign");
    const before = await entriesOf();
    const good = { type: "resolveCondition", conditionId: live.id };

    const cases: [unknown, string][] = [
      [
        { type: "updateCondition", conditionId: deleted.id, name: "Back" },
        "assistantActionService:conditionDeleted",
      ],
      [{ type: "resolveCondition", conditionId: deleted.id }, "assistantActionService:conditionDeleted"],
      [
        { type: "updateCondition", conditionId: foreign.id, name: "Mine" },
        "assistantActionService:conditionNotFound",
      ],
      [{ type: "resolveCondition", conditionId: foreign.id }, "assistantActionService:conditionNotFound"],
      [{ type: "resolveCondition", conditionId: randomUUID() }, "assistantActionService:conditionNotFound"],
    ];
    for (const [bad, code] of cases) {
      expect(refusal(await run("caretaker", [good, bad])), JSON.stringify(bad)).toMatchObject({
        code,
        index: 1,
      });
    }

    // Nothing written: every condition as it was, no change entries.
    expect(ok(await recipientConditionService.getById(u.owner.ctx, live.id))).toMatchObject({
      status: "active",
    });
    expect(ok(await recipientConditionService.getById(u.owner.ctx, deleted.id))).toBeNull();
    expect(ok(await recipientConditionService.getById(elsewhere.ctx, foreign.id))).toMatchObject({
      name: "Foreign",
      status: "active",
    });
    expect(await entriesOf()).toEqual(before);
  });

  it("lets owners, admins and caretakers run a batch, and refuses viewers and outsiders", async () => {
    const { run, todosOf } = await setup();
    for (const who of ["owner", "admin", "caretaker"] as const)
      ok(await run(who, [{ type: "addTodo", title: `By ${who}` }]));
    expect((await todosOf()).map((t) => t.title).sort()).toEqual(["By admin", "By caretaker", "By owner"]);

    for (const who of ["viewer", "outsider"] as const)
      expect(refusal(await run(who, [{ type: "addTodo", title: "Nope" }]))).toMatchObject({
        code: "permissions:unauthorized",
        index: null,
      });
    expect(await todosOf()).toHaveLength(3);
  });

  it("keeps via out of reach of edits: a member's update can't set it", async () => {
    const { u, group, run } = await setup();
    const [[todoId]] = ok(await run("caretaker", [{ type: "addTodo", title: "Book a ride" }])).byAction as [
      [string],
    ];
    ok(await todoService.update(u.caretaker.ctx, todoId, { title: "Book a taxi" }));
    const todo = ok(await todoService.getById(u.viewer.ctx, todoId));
    expect(todo).toMatchObject({ title: "Book a taxi", via: VIA, groupId: group.id });
  });
});

describe("assistantActionService.run: dose ids", () => {
  const doseRows = async (entriesOf: () => Promise<(typeof timelineEntrySchema.$inferSelect)[]>) =>
    (await entriesOf()).filter((e) => e.kind === "dose");
  const detailsOf = (row: { details: unknown }) =>
    row.details as { medicationId: string; status: "given"; passId: string; passLogId: string };

  it("gives a pass's doses their slot ids and one derived round", async () => {
    const { recipient, evening, addMedication, run, entriesOf } = await setup();
    await addMedication("Metformin");
    await addMedication("Lisinopril");
    const occurredAt = minutesAgo(0);

    ok(await run("caretaker", [{ type: "givePass", passId: evening.id, occurredAt }]));

    const rows = await doseRows(entriesOf);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const details = detailsOf(row);
      expect(row.id).toBe(
        doseSlotIdFor(
          { ...details, scheduledFor: evening.time, occurredAt },
          { timeZone: recipient.timeZone, passTime: evening.time },
        ),
      );
    }
    const rounds = new Set(rows.map((row) => detailsOf(row).passLogId));
    expect(rounds.size).toBe(1);
    const today = dayInZone(new Date(occurredAt), recipient.timeZone);
    expect(
      [addDays(today, -1), today, addDays(today, 1)].map((d) => passRoundId(`pass:${evening.id}`, d)),
    ).toContain([...rounds][0]);
  });

  it("doesn't double a slot when a pass is given twice", async () => {
    const { evening, addMedication, run, entriesOf } = await setup();
    await addMedication("Metformin");
    ok(await run("caretaker", [{ type: "givePass", passId: evening.id, occurredAt: minutesAgo(0) }]));

    const again = await run("admin", [{ type: "givePass", passId: evening.id, occurredAt: minutesAgo(0) }]);

    expect(refusal(again).code).toBe("assistantActionService:nothingLeft");
    expect(await doseRows(entriesOf)).toHaveLength(1);
  });

  it("logs a pass once when two runs race, the loser told nothing is left", async () => {
    const { evening, addMedication, run, entriesOf } = await setup();
    await addMedication("Metformin");
    const occurredAt = minutesAgo(0);

    const results = await Promise.all([
      run("caretaker", [{ type: "givePass", passId: evening.id, occurredAt }]),
      run("admin", [{ type: "givePass", passId: evening.id, occurredAt }]),
    ]);

    const refused = results.flatMap((res) => (isError(res) ? [res.code] : []));
    expect(refused.length).toBeLessThanOrEqual(1);
    for (const code of refused) expect(code).toBe("assistantActionService:nothingLeft");
    expect((await doseRows(entriesOf)).filter((row) => !row.deletedAt)).toHaveLength(1);
  });

  it("takes a random id when the slot's id is on a deleted row", async () => {
    const { u, evening, addMedication, run, entriesOf } = await setup();
    await addMedication("Metformin");
    const first = ok(
      await run("caretaker", [{ type: "givePass", passId: evening.id, occurredAt: minutesAgo(0) }]),
    );
    ok(await timelineEntryService.remove(u.caretaker.ctx, first.ids[0]!));

    const second = ok(
      await run("caretaker", [{ type: "givePass", passId: evening.id, occurredAt: minutesAgo(0) }]),
    );

    expect(second.ids[0]).not.toBe(first.ids[0]);
    const rows = await doseRows(entriesOf);
    expect(rows.filter((row) => !row.deletedAt).map((row) => row.id)).toEqual(second.ids);
  });

  it("refuses a pass given twice in one batch, naming the second and writing nothing", async () => {
    const { evening, addMedication, run, entriesOf } = await setup();
    await addMedication("Metformin");
    const occurredAt = minutesAgo(0);

    const res = await run("caretaker", [
      { type: "givePass", passId: evening.id, occurredAt },
      { type: "givePass", passId: evening.id, occurredAt },
    ]);

    expect(refusal(res)).toMatchObject({ code: "assistantActionService:nothingLeft", index: 1 });
    expect(await doseRows(entriesOf)).toHaveLength(0);
  });

  it("answers an interval medication's due instance with its slot id, a second dose on a random one", async () => {
    const { u, group, run, entriesOf, recipient } = await setup();
    // Every 4 hours from due, the first due 30 minutes ago: before the medication was added, and due still.
    const startsAt = minutesAgo(30);
    const schedule = { type: "interval" as const, everyMinutes: 240, from: "due" as const, startsAt };
    const medication = ok(
      await medicationService.create(u.caretaker.ctx, { groupId: group.id, name: "Acetaminophen", schedule }),
    )!;
    const time = timeInZone(new Date(startsAt), recipient.timeZone);
    const log = (occurredAt: string, note?: string) =>
      run("caretaker", [{ type: "logDose", medicationId: medication.id, status: "given", occurredAt, note }]);
    const occurredAt = minutesAgo(1);

    const first = ok(await log(occurredAt));

    const slotId = doseSlotIdFor(
      { medicationId: medication.id, status: "given", scheduledFor: time, occurredAt },
      { timeZone: recipient.timeZone, ...slotIdReach(schedule) },
    );
    expect(first.ids).toEqual([slotId]);
    const [row] = await doseRows(entriesOf);
    expect(row!.details).toMatchObject({ scheduledFor: time, passId: null });

    // The same call again is the dose already there; a second dose for the instance is its own row.
    expect(ok(await log(occurredAt)).ids).toEqual([slotId]);
    const second = ok(await log(minutesAgo(0), "Second dose"));
    expect(second.ids[0]).not.toBe(slotId);
    const rows = await doseRows(entriesOf);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id === second.ids[0])!.details).toMatchObject({ scheduledFor: time });
  });

  describe("in a from-given interval med time", () => {
    const HOUR = 60;
    /** The evening med time every 4 hours from given, first due `startsAt`, with two medications. */
    const inInterval = async (startsAt: string) => {
      const world = await setup();
      const { recipient, evening, addMedication, run } = world;
      const timing = { type: "interval" as const, everyMinutes: 4 * HOUR, from: "given" as const, startsAt };
      await getDb()
        .update(medicationPassSchema)
        .set({ timing })
        .where(eq(medicationPassSchema.id, evening.id));
      const weekAgo = minutesAgo(7 * 24 * HOUR);
      const morphine = await addMedication("Morphine", weekAgo);
      const lorazepam = await addMedication("Lorazepam", weekAgo);
      // The rows too: with a later change, a medication's history starts at its row.
      await getDb()
        .update(medicationSchema)
        .set({ createdAt: weekAgo })
        .where(eq(medicationSchema.groupId, world.group.id));
      const log = async (medicationId: string, occurredAt: string, note?: string) =>
        ok(await run("caretaker", [{ type: "logDose", medicationId, status: "given", occurredAt, note }]))
          .ids[0]!;
      /** The slot id of a given dose in the round due at `at`. */
      const idAt = (medicationId: string, at: string) =>
        doseSlotIdFor(
          { medicationId, status: "given", passId: evening.id, occurredAt: at, slotAt: at },
          { timeZone: recipient.timeZone, byMoment: true },
        );
      const timeOf = (at: string) => timeInZone(new Date(at), recipient.timeZone);
      return { ...world, morphine, lorazepam, log, idAt, timeOf };
    };
    const after = (at: string, minutes: number) =>
      new Date(new Date(at).getTime() + minutes * 60_000).toISOString();

    it("answers the round with its slot id, a second dose on a random one", async () => {
      const startsAt = minutesAgo(30);
      const { evening, morphine, log, idAt, timeOf, entriesOf } = await inInterval(startsAt);
      const occurredAt = minutesAgo(2);

      const first = await log(morphine.id, occurredAt);
      expect(first).toBe(idAt(morphine.id, startsAt));
      const [row] = await doseRows(entriesOf);
      expect(row!.details).toMatchObject({ passId: evening.id, scheduledFor: timeOf(startsAt) });

      // The same call again is the dose already there; another dose for the round is its own row.
      expect(await log(morphine.id, occurredAt)).toBe(first);
      const second = await log(morphine.id, minutesAgo(1), "Second dose");
      const rows = await doseRows(entriesOf);
      expect(rows).toHaveLength(2);
      expect(second).not.toBe(first);
      expect(rows.find((r) => r.id === second)!.details).toMatchObject({
        passId: evening.id,
        scheduledFor: timeOf(startsAt),
      });
    });

    it("joins its other medication's dose to the round the earliest answer fixed", async () => {
      const startsAt = minutesAgo(10 * HOUR);
      const { morphine, lorazepam, log, idAt } = await inInterval(startsAt);
      const earlier = minutesAgo(5 * HOUR);
      expect(await log(morphine.id, earlier)).toBe(idAt(morphine.id, startsAt));

      // Due 4 hours after that dose; lorazepam's own doses alone would put it at the start.
      const round = after(earlier, 4 * HOUR);
      expect(await log(morphine.id, minutesAgo(30))).toBe(idAt(morphine.id, round));
      expect(await log(lorazepam.id, minutesAgo(1))).toBe(idAt(lorazepam.id, round));
    });

    it("goes on from its other medication's answer days ago", async () => {
      const startsAt = minutesAgo(5 * 24 * HOUR);
      const { morphine, lorazepam, log, idAt } = await inInterval(startsAt);
      const earlier = after(startsAt, HOUR);
      expect(await log(morphine.id, earlier)).toBe(idAt(morphine.id, startsAt));

      expect(await log(lorazepam.id, minutesAgo(1))).toBe(idAt(lorazepam.id, after(earlier, 4 * HOUR)));
    });

    it("counts a stopped medication's doses, not a deleted one's, as the device does", async () => {
      const startsAt = minutesAgo(5 * 24 * HOUR);
      const { u, recipient, morphine, lorazepam, log, idAt } = await inInterval(startsAt);
      const earlier = after(startsAt, HOUR);
      await log(morphine.id, earlier);
      ok(
        await medicationService.update(u.caretaker.ctx, morphine.id, {
          status: "discontinued",
          stoppedOn: dayInZone(new Date(), recipient.timeZone),
          stopReason: "prescriberStopped",
        }),
      );

      const round = after(earlier, 4 * HOUR);
      const joined = await log(lorazepam.id, minutesAgo(2));
      expect(joined).toBe(idAt(lorazepam.id, round));

      // Stopped a week ago, it still counts: the due feed takes every medication not deleted.
      ok(await timelineEntryService.remove(u.caretaker.ctx, joined));
      await getDb()
        .update(medicationSchema)
        .set({ updatedAt: minutesAgo(7 * 24 * HOUR) })
        .where(eq(medicationSchema.id, morphine.id));
      const again = await log(lorazepam.id, minutesAgo(1));
      // The round after its dose (its id taken by the removed dose's row), not the first one.
      expect(again).not.toBe(joined);
      expect(again).not.toBe(idAt(lorazepam.id, startsAt));

      // Deleted, its doses answer nothing.
      ok(await timelineEntryService.remove(u.caretaker.ctx, again));
      ok(await medicationService.remove(u.caretaker.ctx, morphine.id));
      expect(await log(lorazepam.id, minutesAgo(1))).toBe(idAt(lorazepam.id, startsAt));
    });

    it("gives the round's doses the same ids with Given all", async () => {
      const startsAt = minutesAgo(30);
      const { evening, morphine, lorazepam, run, idAt } = await inInterval(startsAt);

      const given = ok(
        await run("caretaker", [{ type: "givePass", passId: evening.id, occurredAt: minutesAgo(0) }]),
      );

      const ids = [morphine, lorazepam].map((m) => idAt(m.id, startsAt));
      expect(new Set(given.ids)).toEqual(new Set(ids));
    });
  });

  describe("a med time given by name", () => {
    const LA = "America/Los_Angeles";
    const day = addDays(dayInZone(new Date(), LA), -2);
    const at = (time: string) => zonedInstant(day, time, LA).toISOString();
    const REFUSED = "Nothing in Comfort can be given at that time.";
    /** Comfort (Morphine, Senna) every `hours` from 10:00 two days ago, at the clock when null. */
    const comfortWorld = async (hours: number | null, from: "due" | "given" = "due") => {
      const w = await createWorld();
      const pass = ok(
        await medicationPassService.create(w.u.owner.ctx, {
          groupId: w.group.id,
          name: "Comfort",
          time: "10:00",
        }),
      )!;
      if (hours !== null)
        await getDb()
          .update(medicationPassSchema)
          .set({ timing: { type: "interval", everyMinutes: hours * 60, from, startsAt: at("10:00") } })
          .where(eq(medicationPassSchema.id, pass.id));
      const added = zonedInstant(addDays(day, -10), "09:00", LA).toISOString();
      const add = async (name: string) =>
        ok(
          await medicationService.create(
            w.u.caretaker.ctx,
            { groupId: w.group.id, name, schedule: { type: "scheduled", slots: [{ passId: pass.id }] } },
            { changedAt: added },
          ),
        )!;
      const morphine = await add("Morphine");
      const senna = await add("Senna");
      // The rows too: a medication's slots start at its row.
      await getDb()
        .update(medicationSchema)
        .set({ createdAt: added })
        .where(eq(medicationSchema.groupId, w.group.id));
      /** Runs one action on `day` at `time`, the clock then too. */
      const run = (time: string, action: Record<string, unknown>) =>
        assistantActionService.run(w.u.caretaker.ctx, w.group.id, [{ ...action, occurredAt: at(time) }], {
          via: VIA,
          now: new Date(at(time)),
        });
      const give = (time: string) => run(time, { type: "givePass", passId: pass.id });
      const log = (medicationId: string, time: string) =>
        run(time, { type: "logDose", medicationId, status: "given" });
      /** Each live dose as "medication round", and its time given. */
      const doses = async () => {
        const rows = await getDb()
          .select()
          .from(timelineEntrySchema)
          .where(eq(timelineEntrySchema.groupId, w.group.id));
        return rows
          .filter((e) => e.kind === "dose" && !e.deletedAt)
          .map((e) => {
            const d = e.details as { medicationId: string; scheduledFor: string };
            const name = d.medicationId === morphine.id ? "Morphine" : "Senna";
            return `${name} ${d.scheduledFor} at ${timeInZone(new Date(e.occurredAt), LA)}`;
          })
          .sort();
      };
      return { morphine, senna, pass, give, log, doses };
    };
    const refusedWith = (res: unknown, message: string) => {
      expect(refusal(res).code).toBe("assistantActionService:nothingLeft");
      expect(res).toMatchObject({ message });
    };

    it("from due with none near is refused, though a round is overdue, writing nothing", async () => {
      const w = await comfortWorld(8);
      refusedWith(await w.give("12:30"), REFUSED);
      refusedWith(await w.give("12:30"), REFUSED);
      expect(await w.doses()).toEqual([]);
    });

    it("from due gives the round the time falls in, once", async () => {
      const w = await comfortWorld(4);
      ok(await w.give("13:30"));
      const given = ["Morphine 14:00 at 13:30", "Senna 14:00 at 13:30"];
      expect(await w.doses()).toEqual(given);
      refusedWith(await w.give("13:30"), REFUSED);
      expect(await w.doses()).toEqual(given);
    });

    it("from given, half answered, gives the rest, and a repeat adds nothing", async () => {
      const w = await comfortWorld(4, "given");
      ok(await w.log(w.morphine.id, "10:20"));
      ok(await w.give("12:30"));
      const given = ["Morphine 10:00 at 10:20", "Senna 10:00 at 12:30"];
      expect(await w.doses()).toEqual(given);
      refusedWith(await w.give("12:30"), REFUSED);
      refusedWith(await w.give("12:31"), REFUSED);
      expect(await w.doses()).toEqual(given);
    });

    it("at a clock time gives the overdue round, then says nothing is left today", async () => {
      const w = await comfortWorld(null);
      ok(await w.give("13:30"));
      const given = ["Morphine 10:00 at 13:30", "Senna 10:00 at 13:30"];
      expect(await w.doses()).toEqual(given);
      refusedWith(await w.give("13:30"), "Nothing is left to give in Comfort today.");
      expect(await w.doses()).toEqual(given);
    });
  });

  it("leaves a dose naming no slot on a random id", async () => {
    const { u, group, run, entriesOf, recipient } = await setup();
    const asNeeded = ok(
      await medicationService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Ibuprofen",
        schedule: { type: "asNeeded" },
      }),
    )!;
    const occurredAt = minutesAgo(1);
    const res = ok(
      await run("caretaker", [{ type: "logDose", medicationId: asNeeded.id, status: "given", occurredAt }]),
    );
    const [row] = await doseRows(entriesOf);
    expect(row!.id).toBe(res.ids[0]);
    expect(
      doseSlotIdFor({ ...detailsOf(row!), passId: null, occurredAt }, { timeZone: recipient.timeZone }),
    ).toBeNull();
  });

  it("names no slot once the schedule is unknown, even for a day it still had one", async () => {
    const { u, group, run, entriesOf, recipient } = await setup();
    const medication = ok(
      await medicationService.create(
        u.caretaker.ctx,
        {
          groupId: group.id,
          name: "Metformin",
          schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
        },
        { changedAt: minutesAgo(3 * 24 * 60) },
      ),
    )!;
    ok(await medicationService.update(u.caretaker.ctx, medication.id, { schedule: { type: "unknown" } }));
    const yesterday = addDays(dayInZone(new Date(minutesAgo(0)), recipient.timeZone), -1);
    const occurredAt = zonedInstant(yesterday, "08:00", recipient.timeZone).toISOString();

    const res = ok(
      await run("caretaker", [{ type: "logDose", medicationId: medication.id, status: "given", occurredAt }]),
    );

    const [row] = await doseRows(entriesOf);
    expect(row!.id).toBe(res.ids[0]);
    const { passId, scheduledFor } = row!.details as { passId?: string | null; scheduledFor?: string | null };
    expect([passId ?? null, scheduledFor ?? null]).toEqual([null, null]);
    expect(row!.id).not.toBe(
      doseSlotIdFor(
        { medicationId: medication.id, status: "given", scheduledFor: "08:00", occurredAt },
        { timeZone: recipient.timeZone },
      ),
    );
  });
});

describe("assistantActionService.run: edits (connectors-2)", () => {
  // A fixed clock (the series of B-205/B-206): edits never depend on the time of day.
  const NOW = new Date("2026-11-18T19:00:00.000Z");
  const at = (iso: string) => new Date(iso).toISOString();

  const editSetup = async () => {
    const s = await setup();
    const runAt = (who: keyof typeof s.u, actions: unknown[]) =>
      assistantActionService.run(s.u[who].ctx, s.group.id, actions, { via: VIA, now: NOW });
    const make = async (action: Record<string, unknown>) => {
      const [[id]] = ok(await runAt("owner", [action])).byAction as [[string]];
      return id;
    };
    const pendingOf = async (id: string) =>
      getDb().select().from(noteUpdateSchema).where(eq(noteUpdateSchema.documentId, id));
    const docOf = async (id: string) =>
      (await getDb().select().from(noteDocumentSchema).where(eq(noteDocumentSchema.id, id)))[0];
    return { ...s, runAt, make, pendingOf, docOf };
  };

  it("appends lines at the end of a note, merging pending updates, the member in editors", async () => {
    const { u, group, runAt, make, pendingOf, docOf } = await editSetup();
    const noteId = await make({
      type: "addNote",
      title: "Visit prep",
      text: "Bring the pill box",
      occurredAt: at("2026-11-18T17:00:00Z"),
    });
    // The owner's device has typed a line that isn't compacted yet.
    const ydoc = ok(await noteDocumentService.currentDoc(u.owner.ctx, noteId));
    ok(
      await noteDocumentService.appendUpdate(u.owner.ctx, {
        id: randomUUID(),
        groupId: group.id,
        documentId: noteId,
        data: typeParagraph(ydoc, "Ask about the cough"),
      }),
    );
    ydoc.destroy();
    expect(await pendingOf(noteId)).toHaveLength(1);

    const res = ok(
      await runAt("caretaker", [
        {
          type: "appendToEntry",
          entryId: noteId,
          lines: [
            { text: "Questions for Dr. Lee" },
            { text: "Can the evening dose move earlier?", style: "bullet" },
            { text: "Is the dizziness from the new tablet?", style: "bullet" },
          ],
        },
      ]),
    );
    expect(res.byAction).toEqual([[noteId]]);

    // Compacted at once: both updates folded into the text, in order, nothing pending.
    expect(await pendingOf(noteId)).toEqual([]);
    const doc = (await docOf(noteId))!;
    expect(doc.text).toBe(
      [
        "Bring the pill box",
        "Ask about the cough",
        "Questions for Dr. Lee",
        "• Can the evening dose move earlier?",
        "• Is the dizziness from the new tablet?",
      ].join("\n"),
    );
    expect(Object.keys(doc.editors as Record<string, string>)).toEqual(
      expect.arrayContaining([u.owner.user.id, u.caretaker.user.id]),
    );
    expect(ok(await timelineEntryService.getById(u.viewer.ctx, noteId))?.body).toBe(doc.text);
    // The entry stays the owner's: an edit changes only its text.
    expect(ok(await timelineEntryService.getById(u.viewer.ctx, noteId))).toMatchObject({
      title: "Visit prep",
      createdBy: u.owner.user.id,
    });
  });

  it("makes an event's document when it has none", async () => {
    const { u, group, runAt, docOf } = await editSetup();
    // An event made in the app without notes yet: no document.
    const event = ok(
      await timelineEntryService.create(u.owner.ctx, {
        groupId: group.id,
        kind: "event",
        title: "Cardiology follow-up",
        occurredAt: at("2026-11-24T18:00:00Z"),
        timeZone: "America/Los_Angeles",
      }),
    )!;
    expect(await docOf(event.id)).toBeUndefined();

    ok(
      await runAt("caretaker", [
        { type: "appendToEntry", entryId: event.id, lines: [{ text: "Bring the list" }] },
      ]),
    );
    const doc = (await docOf(event.id))!;
    expect(doc).toMatchObject({ subject: "entry", entryId: event.id, text: "Bring the list" });
    expect(Object.keys(doc.editors as Record<string, string>)).toEqual([u.caretaker.user.id]);
    expect(buildNoteDoc(doc.snapshot).getXmlFragment("default").length).toBe(1);
  });

  it("changes a title and a time, moving an event's end with its start", async () => {
    const { u, group, runAt, make } = await editSetup();
    const noteId = await make({
      type: "addNote",
      text: "Slept well",
      occurredAt: at("2026-11-18T15:00:00Z"),
    });
    const event = ok(
      await timelineEntryService.create(u.owner.ctx, {
        groupId: group.id,
        kind: "event",
        title: "Dentist",
        occurredAt: at("2026-11-25T17:00:00Z"),
        endsAt: at("2026-11-25T18:00:00Z"),
        timeZone: "America/Los_Angeles",
      }),
    )!;

    const res = ok(
      await runAt("caretaker", [
        { type: "updateEntry", entryId: noteId, title: "Night" },
        {
          type: "updateEntry",
          entryId: event.id,
          title: "Dentist: cleaning",
          occurredAt: "2026-11-26T10:30:00-08:00",
        },
      ]),
    );
    expect(res.byAction).toEqual([[noteId], [event.id]]);
    expect(ok(await timelineEntryService.getById(u.viewer.ctx, noteId))).toMatchObject({
      title: "Night",
      body: "Slept well",
      updatedBy: u.caretaker.user.id,
    });
    const moved = ok(await timelineEntryService.getById(u.viewer.ctx, event.id))!;
    expect(moved.title).toBe("Dentist: cleaning");
    expect(new Date(moved.occurredAt).toISOString()).toBe("2026-11-26T18:30:00.000Z");
    expect(new Date(moved.endsAt!).toISOString()).toBe("2026-11-26T19:30:00.000Z");
    expect(moved.via).toBeNull();
  });

  it("refuses too much text, viewers, deleted entries, symptoms and other groups' ids", async () => {
    const { u, group, runAt, make, entriesOf, docOf } = await editSetup();
    const noteId = await make({ type: "addNote", text: "Original", occurredAt: at("2026-11-18T15:00:00Z") });
    const symptomId = await make({
      type: "logSymptom",
      name: "Headache",
      occurredAt: at("2026-11-18T15:00:00Z"),
    });
    const goneId = await make({ type: "addNote", text: "Gone", occurredAt: at("2026-11-18T15:00:00Z") });
    ok(await timelineEntryService.remove(u.owner.ctx, goneId));
    // A paper has a page and a text, and still isn't an assistant's to change.
    const paperId = ok(
      await timelineEntryService.create(u.caretaker.ctx, {
        groupId: group.id,
        kind: "paperwork",
        title: "Discharge papers",
        occurredAt: "2026-11-18T15:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    )!.id;
    const elsewhere = await createUser("elsewhere");
    const { group: other } = await createGroup(elsewhere);
    const [[otherNote]] = ok(
      await assistantActionService.run(
        elsewhere.ctx,
        other.id,
        [{ type: "addNote", text: "Not yours", occurredAt: at("2026-11-18T15:00:00Z") }],
        { via: VIA, now: NOW },
      ),
    ).byAction as [[string]];
    const before = await entriesOf();
    const append = (entryId: string, lines: unknown[] = [{ text: "More" }]) => ({
      type: "appendToEntry",
      entryId,
      lines,
    });

    const cases: [unknown, string, unknown?][] = [
      [
        append(
          noteId,
          Array.from({ length: 51 }, (_, i) => ({ text: `Line ${i}` })),
        ),
        "assistantActionService:invalid",
        [expect.objectContaining({ path: "lines" })],
      ],
      [
        append(noteId, [{ text: "x".repeat(3_000) }, { text: "y".repeat(2_500) }]),
        "assistantActionService:invalid",
        [{ path: "lines", message: "At most 5,000 characters at a time" }],
      ],
      [{ type: "updateEntry", entryId: noteId }, "assistantActionService:invalid"],
      [append(goneId), "assistantActionService:entryDeleted"],
      [{ type: "updateEntry", entryId: goneId, title: "Back" }, "assistantActionService:entryDeleted"],
      [append(symptomId), "assistantActionService:notEditable"],
      [{ type: "updateEntry", entryId: symptomId, title: "Migraine" }, "assistantActionService:notEditable"],
      [append(paperId), "assistantActionService:notEditable"],
      [{ type: "updateEntry", entryId: paperId, title: "Mine now" }, "assistantActionService:notEditable"],
      [append(otherNote), "assistantActionService:entryNotFound"],
      [{ type: "updateEntry", entryId: otherNote, title: "Mine" }, "assistantActionService:entryNotFound"],
      [append(randomUUID()), "assistantActionService:entryNotFound"],
    ];
    for (const [bad, code, issues] of cases) {
      const res = refusal(await runAt("caretaker", [append(noteId, [{ text: "Fine" }]), bad]));
      expect(res, JSON.stringify(bad).slice(0, 200)).toMatchObject({ code, index: 1 });
      if (issues) expect(res.issues).toEqual(issues);
    }
    // The symptom's refusal names lab results among what can be changed, as the service allows.
    const symptomRefused = await runAt("caretaker", [append(symptomId)]);
    expect(isError(symptomRefused) && symptomRefused.message).toContain("lab results");
    expect(refusal(await runAt("viewer", [append(noteId)]))).toMatchObject({
      code: "permissions:unauthorized",
      index: null,
    });

    // Nothing written: the note's text and every entry as they were.
    expect((await docOf(noteId))?.text).toBe("Original");
    expect(await entriesOf()).toEqual(before);
    expect((await docOf(otherNote))?.text).toBe("Not yours");
  });
});

describe("assistantActionService.run: addTodo (planner-3)", () => {
  const WEEKLY = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO";

  it("a repeat with a due day sets the three repeat columns", async () => {
    const { run, todosOf } = await setup();
    const res = ok(
      await run("caretaker", [
        { type: "addTodo", title: "Bins out", dueOn: "2030-06-17", repeatRule: WEEKLY },
      ]),
    );
    const [todo] = await todosOf();
    expect(todo).toMatchObject({
      id: res.byAction[0]![0],
      title: "Bins out",
      dueOn: "2030-06-17",
      repeatRule: WEEKLY,
      repeatStartsOn: "2030-06-17",
      repeatId: todo!.id,
      via: VIA,
    });
  });

  it("a repeat without a due day, or one that doesn't parse, is refused, writing nothing", async () => {
    const { run, todosOf } = await setup();
    expect(
      refusal(await run("caretaker", [{ type: "addTodo", title: "Bins out", repeatRule: WEEKLY }])),
    ).toEqual({
      code: "assistantActionService:invalid",
      index: 0,
      issues: [{ ...REPEAT_NEEDS_DAY_ISSUE }],
    });
    expect(
      refusal(
        await run("caretaker", [
          { type: "addTodo", title: "Bins out", dueOn: "2030-06-17", repeatRule: "FREQ=YEARLY" },
        ]),
      ),
    ).toMatchObject({ code: "assistantActionService:invalid", index: 0 });
    expect(await todosOf()).toEqual([]);
  });

  it("an event it names is a link row; a note, another group's or a deleted event is refused", async () => {
    const { u, group, run, todosOf } = await setup();
    const addEntry = async (ctx: typeof u.owner.ctx, groupId: string, kind: "event" | "note") =>
      ok(
        await timelineEntryService.create(ctx, {
          groupId,
          kind,
          title: kind === "event" ? "Follow-up visit" : "Call notes",
          occurredAt: minutesAgo(60),
          timeZone: "America/Los_Angeles",
        }),
      )!;
    const visit = await addEntry(u.caretaker.ctx, group.id, "event");
    const res = ok(await run("caretaker", [{ type: "addTodo", title: "Book a ride", eventId: visit.id }]));
    const todoId = res.byAction[0]![0]!;
    const [todo] = await todosOf();
    expect(todo).toMatchObject({ id: todoId });
    const links = await getDb()
      .select()
      .from(timelineEntryTodoSchema)
      .where(eq(timelineEntryTodoSchema.todoId, todoId));
    expect(links).toEqual([
      expect.objectContaining({
        id: entryTodoId(visit.id, todoId),
        groupId: group.id,
        entryId: visit.id,
        createdBy: u.caretaker.user.id,
      }),
    ]);

    const note = await addEntry(u.caretaker.ctx, group.id, "note");
    const elsewhere = await createUser("elsewhere");
    const { group: other } = await createGroup(elsewhere);
    const foreign = await addEntry(elsewhere.ctx, other.id, "event");
    const deleted = await addEntry(u.caretaker.ctx, group.id, "event");
    ok(await timelineEntryService.remove(u.caretaker.ctx, deleted.id));
    for (const eventId of [note.id, foreign.id, deleted.id, randomUUID()])
      expect(
        refusal(
          await run("caretaker", [
            { type: "addNote", text: "Fine", occurredAt: minutesAgo(1) },
            { type: "addTodo", title: "Nope", eventId },
          ]),
        ),
      ).toMatchObject({ code: "todoService:badLink", index: 1, issues: [{ path: "eventId" }] });
    expect((await todosOf()).map((t) => t.title)).toEqual(["Book a ride"]);
  });
});
