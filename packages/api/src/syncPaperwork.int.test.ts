import {
  entryMedicationId,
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
  const { group, recipient } = await createGroup(owner);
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
    ...ids.doses.map((id) => patchOp("timeline_entry", id, gone)),
    ...ids.doses.map((id) => deleteOp("record_tag", recordTagId(ids.tag, id))),
    ...linked.map((id) => deleteOp("timeline_entry_medication", entryMedicationId(ids.paper, id))),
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
    patchOp("timeline_entry", ids.paper, gone),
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
  return { api: clientFor(owner.ctx.authUser), save, undo, state };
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
