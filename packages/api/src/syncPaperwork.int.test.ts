import {
  conditionChangeId,
  entryMedicationId,
  entryProviderId,
  getDb,
  medicationChangeId,
  medicationService,
  MEDICATION_UNDO_ADD_METADATA,
  medicationUndoAddMetadata,
  recordTagId,
  TAG_UNDO_ADD_METADATA,
  tagId,
  tagService,
  timelineEntryService,
} from "@caretook/data";
import { recordUndoAddMetadata } from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../data/test/fixtures";
import { clientFor, deleteOp, outcomes, patchOp, putOp } from "./testing";

// sync.upload for a read paper's save and its Undo: the rows one device queues, in its order (snake_case,
// JSON as text, PowerSync's timestamps). A hospital medicine is new, with two doses and the tag; a medicine
// the group has is stopped. Each test makes its own users and group. Nobody and no paper here is real.

const ZONE = "America/Los_Angeles";
const SAVED_AT = "2026-12-22T18:00:00.000000Z";
const UNDONE_AT = "2026-12-22T18:01:00.000000Z";

const setup = async () => {
  const owner = await createUser("owner");
  const other = await createUser("other");
  const { group, recipient } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
  const had = ok(
    await medicationService.create(owner.ctx, {
      groupId: group.id,
      name: "Lisinopril",
      strength: "10 mg",
      schedule: { type: "unknown" },
    }),
  )!;
  const ids = {
    cefazolin: randomUUID(),
    paper: randomUUID(),
    doses: [randomUUID(), randomUUID()] as const,
    tag: tagId(group.id, "hospital"),
  };
  const started = medicationChangeId(ids.cefazolin, SAVED_AT);
  const entry = (data: Record<string, unknown>) => ({
    group_id: group.id,
    recipient_id: recipient.id,
    time_zone: ZONE,
    title: null,
    body: null,
    ...data,
  });
  const change = (medicationId: string, at: string, details: Record<string, unknown>) =>
    putOp(
      "timeline_entry",
      medicationChangeId(medicationId, at),
      entry({
        kind: "medicationChange",
        occurred_at: at,
        details: JSON.stringify({ medicationId, ...details }),
      }),
    );
  const dose = (id: string, medicationId: string, at: string) =>
    putOp(
      "timeline_entry",
      id,
      entry({
        kind: "dose",
        occurred_at: at,
        details: JSON.stringify({ medicationId, status: "given", amount: "1 g" }),
      }),
    );
  const tagged = (target: "entry_id" | "medication_id", id: string) =>
    putOp("record_tag", recordTagId(ids.tag, id), {
      group_id: group.id,
      tag_id: ids.tag,
      entry_id: null,
      todo_id: null,
      provider_id: null,
      medication_id: null,
      [target]: id,
    });
  const linked = [ids.cefazolin, had.id];

  /** The save, as the device's one transaction queues it. */
  const save = [
    putOp("medication", ids.cefazolin, {
      group_id: group.id,
      recipient_id: recipient.id,
      name: "Cefazolin",
      ingredients: JSON.stringify({ lines: [{ strength: "1 g" }] }),
      schedule: JSON.stringify({ type: "unknown" }),
      status: "discontinued",
      stop_reason: "other",
      started_on: "2026-12-19",
      stopped_on: "2026-12-20",
      deleted_at: null,
      created_at: SAVED_AT,
      updated_at: SAVED_AT,
    }),
    change(ids.cefazolin, SAVED_AT, { change: "started" }),
    patchOp("medication", had.id, {
      status: "discontinued",
      stop_reason: "prescriberStopped",
      stopped_on: "2026-12-21",
      updated_at: SAVED_AT,
    }),
    change(had.id, SAVED_AT, {
      change: "stopped",
      stopStatus: "discontinued",
      stopReason: "prescriberStopped",
    }),
    putOp(
      "timeline_entry",
      ids.paper,
      entry({
        kind: "paperwork",
        occurred_at: "2026-12-21T08:00:00.000000Z",
        all_day: 1,
        title: "Discharge papers",
        details: JSON.stringify({ summary: "Home after three days." }),
      }),
    ),
    dose(ids.doses[0], ids.cefazolin, "2026-12-19T15:00:00.000000Z"),
    dose(ids.doses[1], ids.cefazolin, "2026-12-20T15:00:00.000000Z"),
    putOp("tag", ids.tag, {
      group_id: group.id,
      name: "Hospital",
      name_key: "hospital",
      created_at: SAVED_AT,
      updated_at: SAVED_AT,
    }),
    ...ids.doses.map((id) => tagged("entry_id", id)),
    tagged("medication_id", ids.cefazolin),
    ...linked.map((medicationId) =>
      putOp("timeline_entry_medication", entryMedicationId(ids.paper, medicationId), {
        group_id: group.id,
        entry_id: ids.paper,
        medication_id: medicationId,
      }),
    ),
  ];

  const gone = { deleted_at: UNDONE_AT, updated_at: UNDONE_AT };
  /** Its Undo, in the device's order: what used a row goes before the row. */
  const undo = [
    ...ids.doses.map((id) => ({
      ...patchOp("timeline_entry", id, gone),
      metadata: recordUndoAddMetadata([recordTagId(ids.tag, id)]),
    })),
    deleteOp("timeline_entry_medication", entryMedicationId(ids.paper, ids.cefazolin)),
    patchOp("medication", had.id, {
      status: "current",
      stop_reason: null,
      stopped_on: null,
      updated_at: UNDONE_AT,
    }),
    change(had.id, UNDONE_AT, { change: "resumed" }),
    {
      ...patchOp("medication", ids.cefazolin, { ...gone, name: "" }),
      metadata: medicationUndoAddMetadata({ tagIds: [ids.tag], conditionIds: [] }),
    },
    { ...patchOp("timeline_entry", started, gone), metadata: MEDICATION_UNDO_ADD_METADATA },
    {
      ...patchOp("timeline_entry", ids.paper, gone),
      metadata: recordUndoAddMetadata([entryMedicationId(ids.paper, had.id)]),
    },
    { ...deleteOp("tag", ids.tag), metadata: TAG_UNDO_ADD_METADATA },
  ];

  const count = async (sql: string, id: string) =>
    Number((await getDb().$client.query<{ n: string }>(sql, [id])).rows[0]!.n);
  /** What the server has of the paper. */
  const state = async () => ({
    paper: !!ok(await timelineEntryService.getById(owner.ctx, ids.paper)),
    cefazolin: !!ok(await medicationService.getById(owner.ctx, ids.cefazolin)),
    started: !!ok(await timelineEntryService.getById(owner.ctx, started)),
    doses: (await Promise.all(ids.doses.map((id) => timelineEntryService.getById(owner.ctx, id)))).filter(
      (one) => !!ok(one),
    ).length,
    tag: !!ok(await tagService.getById(owner.ctx, ids.tag)),
    tagLinks: await count("SELECT count(*) AS n FROM record_tag WHERE tag_id = $1", ids.tag),
    links: await count("SELECT count(*) AS n FROM timeline_entry_medication WHERE entry_id = $1", ids.paper),
    lisinopril: ok(await medicationService.getById(owner.ctx, had.id))?.status,
  });
  return {
    api: clientFor(owner.ctx.authUser),
    others: clientFor(other.ctx.authUser),
    ids,
    save,
    undo,
    state,
  };
};

const applied = (ops: readonly unknown[]) => ops.map(() => "applied");

describe("sync.upload: a read paper", () => {
  it("applies a save in the device's order: each row after the ones it names", async () => {
    const { api, save, state } = await setup();
    expect(await outcomes(api, save)).toEqual(applied(save));
    expect(await state()).toEqual({
      paper: true,
      cefazolin: true,
      started: true,
      doses: 2,
      tag: true,
      tagLinks: 3,
      links: 2,
      lisinopril: "discontinued",
    });
  });

  it("takes no write of a file's read text: a device only reads it", async () => {
    const { api } = await setup();
    const id = randomUUID();
    expect(
      await outcomes(api, [
        putOp("recipient_document_text", id, { text: "Made-up words" }),
        patchOp("recipient_document_text", id, { text: "Other words" }),
        deleteOp("recipient_document_text", id),
      ]),
    ).toEqual(Array(3).fill("sync:readOnlyTable"));
  });

  it("leaves nothing of a paper saved and undone before the device synced", async () => {
    const { api, save, undo, state } = await setup();
    expect(await outcomes(api, [...save, ...undo])).toEqual(applied([...save, ...undo]));
    expect(await state()).toEqual({
      paper: false,
      cefazolin: false,
      started: false,
      doses: 0,
      tag: false,
      tagLinks: 0,
      links: 0,
      lisinopril: "current",
    });
  });
});

describe("sync.upload: an Undo after another member's change the device hadn't synced", () => {
  it("keeps the dose and the paper they changed, with the dose's tag and the paper's link", async () => {
    const { api, others, ids, save, undo, state } = await setup();
    expect(await outcomes(api, save)).toEqual(applied(save));
    const since = [
      patchOp("timeline_entry", ids.doses[0], {
        details: JSON.stringify({
          medicationId: ids.cefazolin,
          status: "given",
          amount: "1 g",
          note: "Late",
        }),
      }),
      patchOp("timeline_entry", ids.paper, { title: "From the ward" }),
    ];
    expect(await outcomes(others, since)).toEqual(applied(since));
    expect(await outcomes(api, undo)).toEqual(applied(undo));
    // The kept dose's medication stays with it, with its own tag.
    expect(await state()).toMatchObject({
      paper: true,
      cefazolin: true,
      doses: 1,
      tag: true,
      tagLinks: 2,
      links: 1,
    });
  });
});

describe("sync.upload: an Undo of what a paper's save made", () => {
  const AT = "2026-12-22T18:00:00.000000Z";
  const setUp = async () => {
    const owner = await createUser("owner");
    const other = await createUser("other");
    const { group, recipient } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
    const own = { group_id: group.id, recipient_id: recipient.id };
    const id = {
      stay: randomUUID(),
      after: randomUUID(),
      condition: randomUUID(),
      visit: randomUUID(),
      todo: randomUUID(),
      person: randomUUID(),
    };
    const link = entryProviderId(id.visit, id.person);
    const added = conditionChangeId(id.condition, AT);
    const period = (type: string, started_at: string) => ({ ...own, type, started_at, date_only: 0 });
    const save = [
      putOp("provider", id.person, { group_id: group.id, type: "clinician", name: "Ola Fenn, NP" }),
      putOp("care_period", id.stay, period("hospital", "2026-12-18T15:00:00.000000Z")),
      putOp("care_period", id.after, period("home", "2026-12-21T15:00:00.000000Z")),
      putOp("recipient_condition", id.condition, {
        ...own,
        name: "Kidney infection",
        status: "active",
        created_at: AT,
        updated_at: AT,
      }),
      putOp("timeline_entry", id.visit, {
        ...own,
        kind: "event",
        title: "Heart check",
        occurred_at: "2027-01-05T18:00:00.000000Z",
        time_zone: ZONE,
      }),
      putOp("timeline_entry_provider", link, {
        group_id: group.id,
        entry_id: id.visit,
        provider_id: id.person,
      }),
      putOp("todo", id.todo, { ...own, title: "Call the clinic" }),
    ];
    const gone = { deleted_at: "2026-12-22T18:01:00.000000Z" };
    const flagged = (table: string, row: string, ...beside: string[]) => ({
      ...patchOp(table, row, gone),
      metadata: recordUndoAddMetadata(beside),
    });
    const undo = [
      flagged("todo", id.todo),
      flagged("timeline_entry", id.visit, link),
      flagged("recipient_condition", id.condition),
      flagged("timeline_entry", added),
      flagged("care_period", id.after, id.stay),
      flagged("care_period", id.stay, id.after),
    ];
    /** The records still live. */
    const left = async () => {
      const rows = await getDb().$client.query<{ name: string }>(
        `SELECT 'todo' AS name FROM todo WHERE id = $1 AND deleted_at IS NULL
         UNION ALL SELECT 'visit' FROM timeline_entry WHERE id = $2 AND deleted_at IS NULL
         UNION ALL SELECT 'link' FROM timeline_entry_provider l JOIN timeline_entry e ON e.id = l.entry_id
           WHERE l.id = $7 AND e.deleted_at IS NULL
         UNION ALL SELECT 'condition' FROM recipient_condition WHERE id = $3 AND deleted_at IS NULL
         UNION ALL SELECT 'added' FROM timeline_entry WHERE id = $6 AND deleted_at IS NULL
         UNION ALL SELECT 'stay' FROM care_period WHERE id = $4 AND deleted_at IS NULL
         UNION ALL SELECT 'after' FROM care_period WHERE id = $5 AND deleted_at IS NULL`,
        [id.todo, id.visit, id.condition, id.stay, id.after, added, link],
      );
      return rows.rows.map(({ name }) => name).sort();
    };
    const api = clientFor(owner.ctx.authUser);
    expect(await outcomes(api, save)).toEqual(applied(save));
    expect(await left()).toEqual(["added", "after", "condition", "link", "stay", "todo", "visit"]);
    return { api, others: clientFor(other.ctx.authUser), own, id, undo, left };
  };

  it("takes all of it back where nobody has touched it", async () => {
    const { api, undo, left } = await setUp();
    expect(await outcomes(api, undo)).toEqual(applied(undo));
    expect(await left()).toEqual([]);
  });

  it("takes back a visit with every contact its flag names, and a dose with its tag", async () => {
    const { api, own, id } = await setUp();
    const [second, dose, medication] = [randomUUID(), randomUUID(), randomUUID()];
    const tag = tagId(own.group_id, "hospital");
    const links = [id.person, second].map((person) => entryProviderId(id.visit, person));
    const more = [
      putOp("provider", second, { group_id: own.group_id, type: "clinician", name: "Ida Moss, MD" }),
      putOp("timeline_entry_provider", links[1]!, {
        group_id: own.group_id,
        entry_id: id.visit,
        provider_id: second,
      }),
      putOp("medication", medication, { ...own, name: "Cefazolin", schedule: '{"type":"unknown"}' }),
      putOp("timeline_entry", dose, {
        ...own,
        kind: "dose",
        occurred_at: "2026-12-19T15:00:00.000000Z",
        time_zone: ZONE,
        details: JSON.stringify({ medicationId: medication, status: "given", amount: "1 g" }),
      }),
      putOp("tag", tag, { group_id: own.group_id, name: "Hospital", name_key: "hospital" }),
      putOp("record_tag", recordTagId(tag, dose), { group_id: own.group_id, tag_id: tag, entry_id: dose }),
    ];
    expect(await outcomes(api, more)).toEqual(applied(more));
    const live = async () => {
      const { rows } = await getDb().$client.query<{ id: string }>(
        "SELECT id FROM timeline_entry WHERE id = ANY($1) AND deleted_at IS NULL",
        [[id.visit, dose]],
      );
      return rows.map((row) => row.id).sort();
    };
    const undo = (own: (at: number) => string[]) =>
      [id.visit, dose].map((entry, at) => ({
        ...patchOp("timeline_entry", entry, { deleted_at: "2026-12-22T18:01:00.000000Z" }),
        metadata: recordUndoAddMetadata(own(at)),
      }));
    // Named short of one, that one is somebody's use.
    const short = undo((at) => (at ? [] : links.slice(0, 1)));
    expect(await outcomes(api, short)).toEqual(applied(short));
    expect(await live()).toEqual([id.visit, dose].sort());
    const whole = undo((at) => (at ? [recordTagId(tag, dose)] : links));
    expect(await outcomes(api, whole)).toEqual(applied(whole));
    expect(await live()).toEqual([]);
  });

  it("leaves what another member changed or used since, whole: a visit with its contact, a stay with what came after", async () => {
    const { api, others, own, id, undo, left } = await setUp();
    const since = [
      patchOp("care_period", id.after, { place_detail: "At Ana's" }),
      patchOp("recipient_condition", id.condition, { note: "On antibiotics" }),
      patchOp("timeline_entry", id.visit, { place: "Suite 4" }),
      putOp("todo", randomUUID(), { ...own, title: "Find the number", parent_id: id.todo }),
    ];
    expect(await outcomes(others, since)).toEqual(applied(since));
    expect(await outcomes(api, undo)).toEqual(applied(undo));
    expect(await left()).toEqual(["added", "after", "condition", "link", "stay", "todo", "visit"]);
  });
});
