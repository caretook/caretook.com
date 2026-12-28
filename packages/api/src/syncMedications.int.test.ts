import type { DueDosesInput, IntervalAnchor, MedicationChangeDetails } from "@caretook/data";

import {
  doseSlotIdFor,
  dueDoses,
  getDb,
  medicationChangeId,
  medicationConditionService,
  MEDICATION_UNDO_ADD_METADATA,
  medicationModel,
  medicationPassService,
  medicationService,
  medicationUndoAddMetadata,
  noteDocumentService,
  OWN_DOSE_COPY_METADATA,
  PASS_UNDO_ADD_METADATA,
  providerService,
  recipientConditionService,
  recordTagService,
  scheduleHistory,
  scheduleWithPasses,
  STARTED_MOVE_METADATA,
  TAG_UNDO_ADD_METADATA,
  tagService,
  timelineEntryService,
  toChangeTime,
  todoService,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, sqliteTime, upload } from "./testing";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";

// sync.upload for the medication list: rows as a device's SQLite holds them
// (snake_case, JSON as text, dates as "YYYY-MM-DD"), and the change entries
// a device writes with them. Each test makes its own users and group.

const setup = async () => {
  const owner = await createUser("owner");
  const viewer = await createUser("viewer");
  const { group, recipient } = await createGroup(owner, [{ user: viewer.user, role: "viewer" }]);
  /** The group's change entries for a medication, oldest first. */
  const changesOf = async (medicationId: string) => {
    const page = ok(
      await timelineEntryService.list(viewer.ctx, {
        groupId: group.id,
        kinds: ["medicationChange"],
        limit: 100,
      }),
    );
    return page.data
      .filter((e) => (e.details as MedicationChangeDetails).medicationId === medicationId)
      .reverse();
  };
  return {
    group,
    recipient,
    changesOf,
    owner: { ...owner, api: clientFor(owner.ctx.authUser) },
    viewer: { ...viewer, api: clientFor(viewer.ctx.authUser) },
  };
};

const SAVED_AT = "2026-11-17T21:45:25.229000Z";

/** The database's clock: what a row's `created_at` is stamped from. */
const dbNow = async () =>
  new Date((await getDb().$client.query<{ now: Date }>("SELECT now() AS now")).rows[0]!.now);
const EDITED_AT = "2026-11-18T09:00:00.000000Z";

const medicationRow = (groupId: string, recipientId: string, overrides: Record<string, unknown> = {}) => ({
  group_id: groupId,
  recipient_id: recipientId,
  name: "Lisinopril",
  ingredients: JSON.stringify({ lines: [{ strength: "10 mg" }] }),
  form: "tablet",
  dose: "1 tablet",
  directions: null,
  reason: "Blood pressure",
  schedule: JSON.stringify({ type: "scheduled", times: ["08:00"] }),
  status: "current",
  started_on: "2026-11-01",
  stopped_on: null,
  stop_reason: null,
  stop_note: null,
  prescriber_id: null,
  pharmacy_id: null,
  last_filled_on: null,
  quantity: null,
  refills_left: 2,
  rx_number: null,
  deleted_at: null,
  created_at: SAVED_AT,
  updated_at: SAVED_AT,
  created_by: "ignored",
  updated_by: "ignored",
  ...overrides,
});

/** The change entry a device writes beside the medication, as its SQLite row. */
const changeRow = (
  groupId: string,
  recipientId: string,
  medicationId: string,
  at: string,
  change: Record<string, unknown>,
) => ({
  op: "PUT" as const,
  table: "timeline_entry",
  id: medicationChangeId(medicationId, at),
  data: {
    group_id: groupId,
    recipient_id: recipientId,
    kind: "medicationChange",
    occurred_at: at,
    time_zone: "America/Los_Angeles",
    title: null,
    body: null,
    details: JSON.stringify({ medicationId, ...change }),
  },
});

describe("sync.upload: medication", () => {
  it("applies a device's insert, edits and soft delete, and replays safely", async () => {
    const { owner, viewer, group, recipient } = await setup();
    const id = randomUUID();
    const put = { op: "PUT" as const, table: "medication", id, data: medicationRow(group.id, recipient.id) };
    const patch = {
      op: "PATCH" as const,
      table: "medication",
      id,
      data: {
        schedule: JSON.stringify({ type: "scheduled", times: ["20:00", "08:00"] }),
        refills_left: 1,
        last_filled_on: "2026-11-17",
        updated_at: EDITED_AT,
      },
    };

    const res = await owner.api.sync.upload({ ops: [put, patch] });
    expect(res.results).toEqual([
      { id, status: "applied" },
      { id, status: "applied" },
    ]);
    expect(ok(await medicationService.getById(viewer.ctx, id))).toMatchObject({
      name: "Lisinopril",
      recipientId: recipient.id,
      // Uploaded in the old shape (an older build's), stored as slots.
      schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
      startedOn: "2026-11-01",
      refillsLeft: 1,
      lastFilledOn: "2026-11-17",
      createdBy: owner.user.id,
    });
    expect((await upload(owner.api, [put, patch])).every((r) => r.status === "applied")).toBe(true);

    const remove = { op: "PATCH" as const, table: "medication", id, data: { deleted_at: EDITED_AT } };
    expect(await upload(owner.api, [remove])).toEqual([{ id, status: "applied" }]);
    expect(await medicationService.getById(viewer.ctx, id)).toBeNull();
    // A late edit doesn't bring it back; deleting again is a replay.
    const late = { op: "PATCH" as const, table: "medication", id, data: { name: "Back" } };
    expect((await upload(owner.api, [late]))[0]).toMatchObject({
      status: "rejected",
      code: "medicationService:notFound",
    });
    expect(await upload(owner.api, [{ op: "DELETE", table: "medication", id }])).toEqual([
      { id, status: "applied" },
    ]);
  });

  it("saves ingredients, and keeps named ones over a device that hasn't synced them", async () => {
    const { owner, group, recipient } = await setup();
    const id = randomUUID();
    const patch = (ingredients: unknown, at: string) => ({
      op: "PATCH" as const,
      table: "medication",
      id,
      data: { ingredients: JSON.stringify(ingredients), updated_at: at },
    });
    const stored = async () => ok(await medicationService.getById(owner.ctx, id))!.ingredients;
    await upload(owner.api, [
      { op: "PUT", table: "medication", id, data: medicationRow(group.id, recipient.id) },
    ]);
    expect(await stored()).toEqual({ lines: [{ strength: "10 mg" }] });

    const named = { per: "1 tablet", lines: [{ name: "zinc", strength: "11 mg" }, { name: "iron" }] };
    expect((await upload(owner.api, [patch(named, EDITED_AT)]))[0]).toMatchObject({ status: "applied" });
    expect(await stored()).toEqual(named);
    // A scan on a device that still has the one nameless line.
    const scanned = { lines: [{ strength: "20 mg" }], plain: true };
    const late = patch(scanned, "2026-11-18T09:05:00.000000Z");
    expect((await upload(owner.api, [late]))[0]).toMatchObject({ status: "applied" });
    expect(await stored()).toEqual(named);
  });

  it("saves the rest of an offline edit whose strength gives way to someone's named ingredients", async () => {
    const { owner, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const ingredients = { lines: [{ name: "zinc", strength: "11 mg" }] };
    const row = medicationRow(group.id, recipient.id, { ingredients: JSON.stringify(ingredients) });
    await upload(owner.api, [{ op: "PUT", table: "medication", id, data: row }]);
    const before = await changesOf(id);

    const plain = JSON.stringify({ lines: [{ strength: "20 mg" }], plain: true });
    const data = { ingredients: plain, reason: "Cold", updated_at: EDITED_AT };
    const entry = changeRow(group.id, recipient.id, id, EDITED_AT, {
      change: "changed",
      fields: ["strength"],
      before: { strength: "10 mg" },
      after: { strength: "20 mg" },
    });
    const save = [{ op: "PATCH" as const, table: "medication", id, data }, entry];
    const results = await upload(
      owner.api,
      save.map((op) => ({ ...op, write: 7 })),
    );
    expect(results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(ok(await medicationService.getById(owner.ctx, id))).toMatchObject({ ingredients, reason: "Cold" });
    expect(await changesOf(id)).toEqual(before);
  });

  it("keeps a strength queued by a build from before ingredients, a new medication's and an edit's", async () => {
    const { owner, group, recipient } = await setup();
    const id = randomUUID();
    const stored = async () => ok(await medicationService.getById(owner.ctx, id))!.ingredients;
    const { ingredients: _none, ...old } = medicationRow(group.id, recipient.id);
    const put = { op: "PUT" as const, table: "medication", id, data: { ...old, strength: "10 mg" } };
    expect((await upload(owner.api, [put]))[0]).toMatchObject({ status: "applied" });
    expect(await stored()).toEqual({ lines: [{ strength: "10 mg" }] });

    const edit = (data: Record<string, unknown>) => ({ op: "PATCH" as const, table: "medication", id, data });
    const later = edit({ strength: "20 mg", updated_at: EDITED_AT });
    expect((await upload(owner.api, [later]))[0]).toMatchObject({ status: "applied" });
    expect(await stored()).toEqual({ lines: [{ strength: "20 mg" }] });
  });

  it("a medication added offline with a past start date: started on that day, due from when the device added it", async () => {
    const { owner, viewer, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const LA = "America/Los_Angeles";
    // Added at 13:45 in Los Angeles 20 days ago, started 16 days before that, uploaded now.
    const addedDay = addDays(dayInZone(await dbNow(), LA), -20);
    const savedAt = zonedInstant(addedDay, "13:45", LA).toISOString();
    const startedOn = addDays(addedDay, -16);
    const startedAt = zonedInstant(startedOn, "00:00", LA).toISOString();
    const row = medicationRow(group.id, recipient.id, {
      schedule: JSON.stringify({ type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] }),
      started_on: startedOn,
      created_at: savedAt,
      updated_at: savedAt,
    });
    const entry = changeRow(group.id, recipient.id, id, savedAt, {
      change: "started",
      after: { name: "Lisinopril" },
    });
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id, data: row },
        { ...entry, data: { ...entry.data, occurred_at: startedAt } },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied"]);

    const [started, ...rest] = await changesOf(id);
    expect(rest).toEqual([]);
    expect(started).toMatchObject({ id: medicationChangeId(id, savedAt), details: { change: "started" } });
    expect(new Date(started!.occurredAt).toISOString()).toBe(startedAt);

    const stored = ok(await medicationService.getById(viewer.ctx, id))!;
    expect(toChangeTime(stored.createdAt)).toBe(savedAt);
    const medication = { ...stored, createdAt: toChangeTime(stored.createdAt) };
    // With its started entry read, or older than the changes read: the 20:00 after the add counts
    // (a dose logged for it before the upload answers it), the 08:00 before it doesn't.
    const read = { id: started!.id, occurredAt: startedAt, details: started!.details };
    for (const changes of [[read], []]) {
      const history = scheduleHistory({ medication, changes, timeZone: LA });
      expect(history.slotsOn(addDays(addedDay, -1)).map((s) => s.time)).toEqual([]);
      expect(history.slotsOn(addedDay).map((s) => s.time)).toEqual(["20:00"]);
    }
  });

  it("a device clock far in the past dates the add at most the bound back, so the days before stay not due", async () => {
    const { owner, viewer, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const LA = "America/Los_Angeles";
    const savedAt = "2001-05-03T20:00:00.000Z";
    const uploadedAt = (await dbNow()).getTime();
    const row = medicationRow(group.id, recipient.id, {
      schedule: JSON.stringify({ type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] }),
      started_on: null,
      created_at: savedAt,
      updated_at: savedAt,
    });
    const entry = changeRow(group.id, recipient.id, id, savedAt, {
      change: "started",
      after: { name: "Lisinopril" },
    });
    const res = await owner.api.sync.upload({
      ops: [{ op: "PUT", table: "medication", id, data: row }, entry],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied"]);

    const stored = ok(await medicationService.getById(viewer.ctx, id))!;
    const createdAt = toChangeTime(stored.createdAt)!;
    const bound = uploadedAt - medicationModel.ADDED_AT_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
    expect(Date.parse(createdAt)).toBeGreaterThanOrEqual(bound - 60_000);
    expect(Date.parse(createdAt)).toBeLessThan(bound + 60_000);
    // Its "started" entry keeps the device's id and sits at the add as stored.
    const [started, ...rest] = await changesOf(id);
    expect(rest).toEqual([]);
    expect(started).toMatchObject({ id: medicationChangeId(id, savedAt), details: { change: "started" } });
    expect(new Date(started!.occurredAt).toISOString()).toBe(createdAt);

    const today = dayInZone(new Date(uploadedAt), LA);
    const medication = { ...stored, createdAt };
    const read = { id: started!.id, occurredAt: createdAt, details: started!.details };
    for (const changes of [[read], []]) {
      const history = scheduleHistory({ medication, changes, timeZone: LA });
      for (const day of ["2001-05-04", addDays(today, -60), addDays(today, -32)])
        expect(history.slotsOn(day).map((s) => s.time)).toEqual([]);
      expect(history.slotsOn(addDays(today, -2)).map((s) => s.time)).toEqual(["08:00", "20:00"]);
    }
  });

  it("takes the type a device set, and none from an older build; no entry for it", async () => {
    const { owner, viewer, group, recipient, changesOf } = await setup();
    const typed = randomUUID();
    const older = randomUUID();
    const res = await owner.api.sync.upload({
      ops: [
        {
          op: "PUT",
          table: "medication",
          id: typed,
          data: medicationRow(group.id, recipient.id, { name: "Vitamin D3", type: "supplement" }),
        },
        // A build from before types: no `type` column at all.
        { op: "PUT", table: "medication", id: older, data: medicationRow(group.id, recipient.id) },
        { op: "PATCH", table: "medication", id: older, data: { type: "otc", updated_at: EDITED_AT } },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    expect(ok(await medicationService.getById(viewer.ctx, typed))?.type).toBe("supplement");
    expect(ok(await medicationService.getById(viewer.ctx, older))?.type).toBe("otc");
    // Setting the type is not a change the timeline records.
    expect((await changesOf(older)).map((c) => (c.details as MedicationChangeDetails).change)).toEqual([
      "started",
    ]);

    const cleared = await owner.api.sync.upload({
      ops: [{ op: "PATCH", table: "medication", id: typed, data: { type: null, updated_at: EDITED_AT } }],
    });
    expect(cleared.results).toEqual([{ id: typed, status: "applied" }]);
    expect(ok(await medicationService.getById(viewer.ctx, typed))?.type).toBeNull();
  });

  it("handles a medication created and deleted before it uploaded, and a DELETE", async () => {
    const { owner, group, recipient } = await setup();
    const id = randomUUID();
    const data = medicationRow(group.id, recipient.id, { deleted_at: EDITED_AT });
    expect(await upload(owner.api, [{ op: "PUT", table: "medication", id, data }])).toEqual([
      { id, status: "applied" },
    ]);
    expect(await medicationService.getById(owner.ctx, id)).toBeNull();
    expect(
      ok(await medicationService.getById(owner.ctx, id, { includeDeleted: true }))?.deletedAt,
    ).not.toBeNull();

    const other = randomUUID();
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id: other, data: medicationRow(group.id, recipient.id) },
        { op: "DELETE", table: "medication", id: other },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(await medicationService.getById(owner.ctx, other)).toBeNull();
  });

  it("stops and restarts a medication from the columns a device changed", async () => {
    const { owner, group, recipient } = await setup();
    const id = randomUUID();
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id, data: medicationRow(group.id, recipient.id) },
        {
          op: "PATCH",
          table: "medication",
          id,
          data: {
            status: "discontinued",
            stopped_on: "2026-11-18",
            stop_reason: "sideEffects",
            updated_at: EDITED_AT,
          },
        },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(ok(await medicationService.getById(owner.ctx, id))).toMatchObject({
      status: "discontinued",
      stoppedOn: "2026-11-18",
      stopReason: "sideEffects",
    });

    // Discontinued with no reason is refused, with the field it's about.
    const noReason = await owner.api.sync.upload({
      ops: [{ op: "PATCH", table: "medication", id, data: { stop_reason: null } }],
    });
    expect(noReason.results[0]).toMatchObject({
      status: "rejected",
      code: "medicationService:invalid",
      issues: [{ path: "stopReason" }],
    });
  });

  it("never changes a medication's group or recipient, and refuses viewers", async () => {
    const { owner, viewer, group, recipient } = await setup();
    const other = await setup();
    const id = randomUUID();
    const put = { op: "PUT" as const, table: "medication", id, data: medicationRow(group.id, recipient.id) };

    expect((await upload(viewer.api, [put]))[0]).toMatchObject({
      status: "rejected",
      code: "permissions:unauthorized",
    });
    expect(await medicationService.getById(owner.ctx, id)).toBeNull();
    await owner.api.sync.upload({ ops: [put] });

    const results = (
      await owner.api.sync.upload({
        ops: [
          { op: "PATCH", table: "medication", id, data: { group_id: other.group.id } },
          { op: "PATCH", table: "medication", id, data: { recipient_id: other.recipient.id } },
          { ...put, data: medicationRow(other.group.id, other.recipient.id) },
        ],
      })
    ).results;
    expect(results.map((r) => (r.status === "rejected" ? r.code : r.status))).toEqual([
      "medicationService:immutable",
      "medicationService:immutable",
      "medicationService:immutable",
    ]);
    expect(ok(await medicationService.getById(owner.ctx, id))).toMatchObject({
      groupId: group.id,
      name: "Lisinopril",
    });
  });

  it("takes the pharmacy a device chose", async () => {
    const { owner, group, recipient } = await setup();
    const pharmacy = ok(
      await providerService.create(owner.ctx, {
        groupId: group.id,
        type: "pharmacy",
        name: "Corner Pharmacy",
      }),
    )!;
    const id = randomUUID();
    const good = medicationRow(group.id, recipient.id, { pharmacy_id: pharmacy.id });
    expect(await upload(owner.api, [{ op: "PUT", table: "medication", id, data: good }])).toEqual([
      { id, status: "applied" },
    ]);
    expect(ok(await medicationService.getById(owner.ctx, id))?.pharmacyId).toBe(pharmacy.id);
  });
});

describe("sync.upload: medication change entries", () => {
  it("ends as one entry when the device's change entry follows the medication", async () => {
    const { owner, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const ops = [
      { op: "PUT" as const, table: "medication", id, data: medicationRow(group.id, recipient.id) },
      changeRow(group.id, recipient.id, id, SAVED_AT, { change: "started", after: { name: "Lisinopril" } }),
      { op: "PATCH" as const, table: "medication", id, data: { dose: "2 tablets", updated_at: EDITED_AT } },
      changeRow(group.id, recipient.id, id, EDITED_AT, {
        change: "changed",
        fields: ["dose"],
        before: { dose: "1 tablet" },
        after: { dose: "2 tablets" },
      }),
    ];

    const res = await owner.api.sync.upload({ ops });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied", "applied"]);
    const changes = await changesOf(id);
    expect(changes.map((c) => c.id)).toEqual([
      medicationChangeId(id, SAVED_AT),
      medicationChangeId(id, EDITED_AT),
    ]);
    // The service's copy stands: it has every tracked field, not the device's shorter summary.
    expect(changes[0]).toMatchObject({
      createdBy: owner.user.id,
      details: { change: "started", after: { name: "Lisinopril", strength: "10 mg", dose: "1 tablet" } },
    });
    expect(changes[1]?.details).toMatchObject({
      change: "changed",
      fields: ["dose"],
      after: { dose: "2 tablets" },
    });

    // The whole batch again changes nothing.
    expect((await upload(owner.api, ops)).every((r) => r.status === "applied")).toBe(true);
    expect(await changesOf(id)).toHaveLength(2);
  });

  it("ends as one entry when the device's change entry comes before the medication", async () => {
    const { owner, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const entry = changeRow(group.id, recipient.id, id, SAVED_AT, {
      change: "started",
      after: { name: "Lisinopril" },
    });
    const put = { op: "PUT" as const, table: "medication", id, data: medicationRow(group.id, recipient.id) };

    const res = await owner.api.sync.upload({ ops: [entry, put] });
    // Nobody writes a change entry by hand: the service writes it with the medication.
    expect(res.results[0]).toMatchObject({
      status: "rejected",
      code: "timelineEntryService:systemWrittenKind",
    });
    expect(res.results[1]).toEqual({ id, status: "applied" });
    const changes = await changesOf(id);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.id).toBe(entry.id);
  });

  it("writes a refill's entry for an edit that lowers the refills left, and drops a change entry whose medication was refused", async () => {
    const { owner, viewer, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id, data: medicationRow(group.id, recipient.id) },
        {
          op: "PATCH",
          table: "medication",
          id,
          data: { refills_left: 0, quantity: "30 tablets", updated_at: EDITED_AT },
        },
      ],
    });
    expect((await changesOf(id)).map((entry) => (entry.details as { change: string }).change).sort()).toEqual(
      ["refilled", "started"],
    );

    const refused = randomUUID();
    const res = await viewer.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id: refused, data: medicationRow(group.id, recipient.id) },
        changeRow(group.id, recipient.id, refused, SAVED_AT, { change: "started" }),
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(await changesOf(refused)).toHaveLength(0);
  });

  it("takes a device's start day edit: the medication's update moves the 'started' entry, and the device's flagged move of it is dropped (B-2503)", async () => {
    const { owner, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const entryId = medicationChangeId(id, SAVED_AT);
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id, data: medicationRow(group.id, recipient.id) },
        {
          op: "PATCH",
          table: "medication",
          id,
          data: { started_on: "2026-11-10", updated_at: EDITED_AT },
        },
        {
          op: "PATCH",
          table: "timeline_entry",
          id: entryId,
          data: { occurred_at: "2026-11-10 08:00:00.000Z", updated_at: EDITED_AT },
          metadata: STARTED_MOVE_METADATA,
        },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    const changes = await changesOf(id);
    expect(changes.map((c) => [c.id, new Date(c.occurredAt).toISOString()])).toEqual([
      [entryId, "2026-11-10T08:00:00.000Z"],
    ]);
  });

  it("lets a device delete a change entry, as a correction", async () => {
    const { owner, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    await owner.api.sync.upload({
      ops: [{ op: "PUT", table: "medication", id, data: medicationRow(group.id, recipient.id) }],
    });
    const entryId = medicationChangeId(id, SAVED_AT);
    const res = await owner.api.sync.upload({
      ops: [{ op: "PATCH", table: "timeline_entry", id: entryId, data: { deleted_at: EDITED_AT } }],
    });
    expect(res.results).toEqual([{ id: entryId, status: "applied" }]);
    expect(await changesOf(id)).toHaveLength(0);
    expect(ok(await medicationService.getById(owner.ctx, id))).toMatchObject({ status: "current" });
  });

  // medications.mjs's offline form steps: what the
  // add sheet, the edit sheet and Discontinue queue offline, uploaded together.
  it("takes an offline add with a new prescriber, an edit and a discontinue as one batch: the prescriber linked, one entry each", async () => {
    const { owner, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const prescriberId = randomUUID();
    const STOPPED_AT = "2026-11-18T10:00:00.000000Z";
    const ops = [
      {
        op: "PUT" as const,
        table: "provider",
        id: prescriberId,
        data: {
          group_id: group.id,
          type: "clinician",
          name: "Dr. Ada Moss",
          specialty: null,
          phones: "[]",
          email: null,
          address: null,
          website: null,
          status: "current",
          is_primary: 0,
          deleted_at: null,
          created_by: "ignored",
        },
      },
      {
        op: "PUT" as const,
        table: "medication",
        id,
        data: medicationRow(group.id, recipient.id, { name: "Albuterol", prescriber_id: prescriberId }),
      },
      changeRow(group.id, recipient.id, id, SAVED_AT, { change: "started", after: { name: "Albuterol" } }),
      { op: "PATCH" as const, table: "medication", id, data: { dose: "2 puffs", updated_at: EDITED_AT } },
      changeRow(group.id, recipient.id, id, EDITED_AT, {
        change: "changed",
        fields: ["dose"],
        before: { dose: "1 tablet" },
        after: { dose: "2 puffs" },
      }),
      {
        op: "PATCH" as const,
        table: "medication",
        id,
        data: {
          status: "discontinued",
          stopped_on: "2026-11-18",
          stop_reason: "ineffective",
          updated_at: STOPPED_AT,
        },
      },
      changeRow(group.id, recipient.id, id, STOPPED_AT, {
        change: "stopped",
        stopStatus: "discontinued",
        stopReason: "ineffective",
      }),
    ];

    const res = await owner.api.sync.upload({ ops });
    expect(res.results.map((r) => r.status)).toEqual(Array(ops.length).fill("applied"));
    expect(ok(await medicationService.getById(owner.ctx, id))).toMatchObject({
      name: "Albuterol",
      dose: "2 puffs",
      status: "discontinued",
      stopReason: "ineffective",
      prescriberId,
    });
    expect(ok(await providerService.getById(owner.ctx, prescriberId))).toMatchObject({
      name: "Dr. Ada Moss",
      type: "clinician",
    });
    const changes = await changesOf(id);
    expect(changes.map((c) => (c.details as MedicationChangeDetails).change)).toEqual([
      "started",
      "changed",
      "stopped",
    ]);
    expect(changes.map((c) => c.id)).toEqual(
      [SAVED_AT, EDITED_AT, STOPPED_AT].map((at) => medicationChangeId(id, at)),
    );
  });

  it("takes the Dose sheet's quick add (a medication, its Started entry and a dose, offline) as one batch, and a replay", async () => {
    const { owner, viewer, group, recipient, changesOf } = await setup();
    const id = randomUUID();
    const doseId = randomUUID();
    // As `logDoseOfNewMedication` writes them, in its one transaction's order.
    const ops = [
      {
        op: "PUT" as const,
        table: "medication",
        id,
        data: medicationRow(group.id, recipient.id, {
          name: "Ibuprofen",
          ingredients: null,
          form: null,
          dose: "2 tablets",
          reason: null,
          schedule: JSON.stringify({ type: "asNeeded" }),
          started_on: null,
          refills_left: null,
          type: "otc",
        }),
      },
      changeRow(group.id, recipient.id, id, SAVED_AT, {
        change: "started",
        after: { name: "Ibuprofen", dose: "2 tablets", schedule: { type: "asNeeded" } },
      }),
      {
        op: "PUT" as const,
        table: "timeline_entry",
        id: doseId,
        data: {
          group_id: group.id,
          recipient_id: recipient.id,
          kind: "dose",
          occurred_at: "2026-11-17T21:40:00.000000Z",
          time_zone: "America/Los_Angeles",
          title: null,
          body: null,
          details: JSON.stringify({
            medicationId: id,
            status: "given",
            amount: "2 tablets",
            note: "Headache",
          }),
        },
      },
    ];

    for (let run = 0; run < 2; run++) {
      const res = await owner.api.sync.upload({ ops });
      expect(res.results).toEqual(ops.map((o) => ({ id: o.id, status: "applied" })));
    }
    expect(ok(await medicationService.getById(viewer.ctx, id))).toMatchObject({
      name: "Ibuprofen",
      dose: "2 tablets",
      type: "otc",
      status: "current",
      schedule: { type: "asNeeded" },
    });
    const changes = await changesOf(id);
    expect(changes.map((c) => [c.id, (c.details as MedicationChangeDetails).change])).toEqual([
      [medicationChangeId(id, SAVED_AT), "started"],
    ]);
    expect(ok(await timelineEntryService.getById(viewer.ctx, doseId))).toMatchObject({
      kind: "dose",
      details: { medicationId: id, status: "given", amount: "2 tablets", note: "Headache" },
      createdBy: owner.user.id,
    });
  });
});

describe("sync.upload: doses and medication notes", () => {
  it("applies a device's dose, its edit and its delete", async () => {
    const { owner, viewer, group, recipient } = await setup();
    const medicationId = randomUUID();
    await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id: medicationId, data: medicationRow(group.id, recipient.id) },
      ],
    });

    const doseRow = (medication: string, details: Record<string, unknown> = {}) => ({
      group_id: group.id,
      recipient_id: recipient.id,
      kind: "dose",
      occurred_at: "2026-11-18T16:05:00.000000Z",
      time_zone: "America/Los_Angeles",
      title: null,
      body: null,
      details: JSON.stringify({ medicationId: medication, status: "given", amount: "1 tablet", ...details }),
    });
    const id = randomUUID();
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "timeline_entry", id, data: doseRow(medicationId, { scheduledFor: "08:00" }) },
        {
          op: "PATCH",
          table: "timeline_entry",
          id,
          data: { details: JSON.stringify({ medicationId, status: "skipped", note: "Asleep" }) },
        },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(ok(await timelineEntryService.getById(viewer.ctx, id))).toMatchObject({
      kind: "dose",
      details: { medicationId, status: "skipped", note: "Asleep" },
      createdBy: owner.user.id,
    });

    await owner.api.sync.upload({
      ops: [{ op: "PATCH", table: "timeline_entry", id, data: { deleted_at: EDITED_AT } }],
    });
    expect(await timelineEntryService.getById(viewer.ctx, id)).toBeNull();
  });

  it("keeps a Given all round's pass and round ids, and its Undo removes exactly those doses", async () => {
    const { owner, viewer, group, recipient } = await setup();
    const meds = [randomUUID(), randomUUID(), randomUUID()];
    await owner.api.sync.upload({
      ops: meds.map((id) => ({
        op: "PUT" as const,
        table: "medication",
        id,
        data: medicationRow(group.id, recipient.id),
      })),
    });
    const passId = randomUUID();
    const passLogId = randomUUID();
    const dose = (medicationId: string, status = "given") => ({
      group_id: group.id,
      recipient_id: recipient.id,
      kind: "dose",
      occurred_at: "2026-11-18T16:05:00.000000Z",
      time_zone: "America/Los_Angeles",
      title: null,
      body: null,
      details: JSON.stringify({ medicationId, status, scheduledFor: "08:00", passId, passLogId }),
    });
    // One refused earlier, then Given all for the other two, in the same round.
    const ids = meds.map(() => randomUUID());
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "timeline_entry", id: ids[0]!, data: dose(meds[0]!, "refused") },
        { op: "PUT", table: "timeline_entry", id: ids[1]!, data: dose(meds[1]!) },
        { op: "PUT", table: "timeline_entry", id: ids[2]!, data: dose(meds[2]!) },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    for (const id of ids)
      expect(ok(await timelineEntryService.getById(viewer.ctx, id))).toMatchObject({
        details: { passId, passLogId, scheduledFor: "08:00" },
      });

    // Undo: the device soft-deletes exactly Given all's two.
    await owner.api.sync.upload({
      ops: ids.slice(1).map((id) => ({
        op: "PATCH" as const,
        table: "timeline_entry",
        id,
        data: { deleted_at: EDITED_AT },
      })),
    });
    expect(await timelineEntryService.getById(viewer.ctx, ids[0]!)).not.toBeNull();
    for (const id of ids.slice(1)) expect(await timelineEntryService.getById(viewer.ctx, id)).toBeNull();
  });

  it("creates a medication's document from a device", async () => {
    const { owner, viewer, group, recipient } = await setup();
    const id = randomUUID();
    const res = await owner.api.sync.upload({
      ops: [
        { op: "PUT", table: "medication", id, data: medicationRow(group.id, recipient.id) },
        {
          op: "PUT",
          table: "note_document",
          id,
          data: {
            group_id: group.id,
            subject: "medication",
            medication_id: id,
            entry_id: null,
            provider_id: null,
          },
        },
      ],
    });
    expect(res.results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(ok(await noteDocumentService.getById(viewer.ctx, id))).toMatchObject({
      subject: "medication",
      medicationId: id,
    });
  });
});

// One device adds a list of medications and undoes it: what the group did with one meanwhile, it hasn't synced.
describe("sync.upload: an Undo of adding medications", () => {
  it.each(["nothing", "an edit"])("after another writer made %s", async (since) => {
    const owner = await createUser("owner");
    const other = await createUser("other");
    const { group, recipient } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
    const own = clientFor(owner.ctx.authUser);
    const id = randomUUID();
    const started = changeRow(group.id, recipient.id, id, SAVED_AT, { change: "started" });
    const made = [
      { op: "PUT" as const, table: "medication", id, data: medicationRow(group.id, recipient.id) },
      started,
    ];
    expect(await outcomes(own, made)).toEqual(["applied", "applied"]);
    if (since === "an edit") {
      const edit = { directions: "With food", updated_at: EDITED_AT };
      expect(
        await outcomes(clientFor(other.ctx.authUser), [{ op: "PATCH", table: "medication", id, data: edit }]),
      ).toEqual(["applied"]);
    }

    const gone = { deleted_at: EDITED_AT, updated_at: EDITED_AT };
    const undo = [
      { op: "PATCH" as const, table: "timeline_entry", id: started.id, data: gone },
      { op: "PATCH" as const, table: "medication", id, data: { ...gone, name: "" } },
    ].map((op) => ({ ...op, metadata: MEDICATION_UNDO_ADD_METADATA }));
    expect(await outcomes(own, undo)).toEqual(["applied", "applied"]);
    const kept = since !== "nothing";
    expect(!!ok(await medicationService.getById(owner.ctx, id))).toBe(kept);
    // Its "started" entry goes or stays with it.
    expect(!!ok(await timelineEntryService.getById(owner.ctx, started.id))).toBe(kept);
  });
});

// The med time a medication's save made goes with its Undo, unless the group has used it since.
describe("sync.upload: an Undo of adding a med time with a medication", () => {
  it.each(["nothing", "a new time", "another medication in it"])("after %s", async (since) => {
    const owner = await createUser("owner");
    const other = await createUser("other");
    const { group, recipient } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
    const own = clientFor(owner.ctx.authUser);
    const id = randomUUID();
    const pass = { group_id: group.id, recipient_id: recipient.id, name: "Teatime", time: "16:00" };
    expect(
      await outcomes(own, [{ op: "PUT", table: "medication_pass", id, data: { ...pass, sort_order: 9 } }]),
    ).toEqual(["applied"]);
    if (since === "a new time") ok(await medicationPassService.update(other.ctx, id, { time: "16:30" }));
    if (since === "another medication in it")
      ok(
        await medicationService.create(other.ctx, {
          groupId: group.id,
          name: "Metformin",
          schedule: { type: "scheduled", slots: [{ passId: id }] },
        }),
      );
    const undo = {
      op: "PATCH" as const,
      table: "medication_pass",
      id,
      data: { name: "", deleted_at: EDITED_AT, updated_at: EDITED_AT },
      metadata: PASS_UNDO_ADD_METADATA,
    };
    expect(await outcomes(own, [undo])).toEqual(["applied"]);
    expect(!!ok(await medicationPassService.getById(owner.ctx, id))).toBe(since !== "nothing");
  });
});

// "More details" saves one medication with its tags and conditions, which upload after it: the Undo names them.
describe("sync.upload: an Undo of adding a medication with its own tags and conditions", () => {
  const added = async () => {
    const owner = await createUser("owner");
    const other = await createUser("other");
    const { group, recipient } = await createGroup(owner, [{ user: other.user, role: "caretaker" }]);
    const own = clientFor(owner.ctx.authUser);
    const id = randomUUID();
    const started = changeRow(group.id, recipient.id, id, SAVED_AT, { change: "started" });
    const made = [
      { op: "PUT" as const, table: "medication", id, data: medicationRow(group.id, recipient.id) },
      started,
    ];
    expect(await outcomes(own, made)).toEqual(["applied", "applied"]);
    const tag = async (name: string, by = owner) => {
      const { id: tagId } = ok(await tagService.create(by.ctx, { groupId: group.id, name, color: null }))!;
      ok(await recordTagService.link(by.ctx, { groupId: group.id, tagId, medicationId: id }));
      return tagId;
    };
    const tagId = await tag("Heart");
    const condition = ok(
      await recipientConditionService.create(owner.ctx, { groupId: group.id, name: "High blood pressure" }),
    )!;
    ok(
      await medicationConditionService.link(owner.ctx, {
        groupId: group.id,
        medicationId: id,
        conditionId: condition.id,
      }),
    );
    const gone = { deleted_at: EDITED_AT, updated_at: EDITED_AT };
    const undo = (metadata: string) => [
      { op: "PATCH" as const, table: "medication", id, data: { ...gone, name: "" }, metadata },
      {
        op: "PATCH" as const,
        table: "timeline_entry",
        id: started.id,
        data: gone,
        metadata: MEDICATION_UNDO_ADD_METADATA,
      },
    ];
    const links = async () => {
      const db = getDb().$client;
      const tags = await db.query(`SELECT id FROM record_tag WHERE medication_id = $1`, [id]);
      const conditions = await db.query(`SELECT id FROM medication_condition WHERE medication_id = $1`, [id]);
      return { tags: tags.rows.length, conditions: conditions.rows.length };
    };
    const lives = async () => ({
      medication: !!ok(await medicationService.getById(owner.ctx, id)),
      entry: !!ok(await timelineEntryService.getById(owner.ctx, started.id)),
    });
    const named = medicationUndoAddMetadata({ tagIds: [tagId], conditionIds: [condition.id] });
    return {
      ...{ owner, other, own, id, tag, undo, links, lives, named },
      ...{ groupId: group.id, tagId, conditionId: condition.id },
    };
  };

  it("takes them back with the medication and its entry, and a second Undo changes nothing", async () => {
    const { own, undo, links, lives, named } = await added();
    expect(await outcomes(own, undo(named))).toEqual(["applied", "applied"]);
    expect(await lives()).toEqual({ medication: false, entry: false });
    expect(await links()).toEqual({ tags: 0, conditions: 0 });
    expect(await outcomes(own, undo(named))).toEqual(["applied", "applied"]);
    expect(await lives()).toEqual({ medication: false, entry: false });
  });

  it.each(["another member's tag", "an edit"])("keeps all of it after %s since", async (since) => {
    const { own, other, id, tag, undo, links, lives, named } = await added();
    if (since === "an edit") {
      const edit = { directions: "With food", updated_at: EDITED_AT };
      expect(
        await outcomes(clientFor(other.ctx.authUser), [{ op: "PATCH", table: "medication", id, data: edit }]),
      ).toEqual(["applied"]);
    } else await tag("Morning", other);
    const before = await links();
    expect(await outcomes(own, undo(named))).toEqual(["applied", "applied"]);
    expect(await lives()).toEqual({ medication: true, entry: true });
    expect(await links()).toEqual(before);
  });

  it("keeps all of it when another member took its tag off and put it back: that link is theirs now", async () => {
    const { own, other, id, undo, links, lives, named } = await added();
    const db = getDb().$client;
    const { rows } = await db.query<{ id: string; tag_id: string; group_id: string }>(
      `SELECT id, tag_id, group_id FROM record_tag WHERE medication_id = $1`,
      [id],
    );
    const [link] = rows;
    ok(await recordTagService.unlink(other.ctx, link!.id));
    ok(
      await recordTagService.link(other.ctx, {
        groupId: link!.group_id,
        tagId: link!.tag_id,
        medicationId: id,
      }),
    );
    expect(await outcomes(own, undo(named))).toEqual(["applied", "applied"]);
    expect(await lives()).toEqual({ medication: true, entry: true });
    expect(await links()).toEqual({ tags: 1, conditions: 1 });
  });

  // Another member takes a named link off and puts it back while the Undo runs: it waits for them (B-3796).
  it.each(["record_tag", "medication_condition"])(
    "keeps all of it when a %s link of its own is being put back by another member",
    async (table) => {
      const { owner, other, id, links, lives, tagId, conditionId } = await added();
      const db = await getDb().$client.connect();
      try {
        await db.query("BEGIN");
        const { rows } = await db.query<Record<string, unknown>>(
          `DELETE FROM ${table} WHERE medication_id = $1 RETURNING *`,
          [id],
        );
        const back = { ...rows[0], created_by: other.user.id, updated_by: other.user.id };
        await db.query(`INSERT INTO ${table} SELECT * FROM json_populate_record(NULL::${table}, $1)`, [
          JSON.stringify(back),
        ]);
        const undone = medicationService.undoAdd(owner.ctx, id, {
          tagIds: [tagId],
          conditionIds: [conditionId],
        });
        // On another connection: one transaction sees the first answer again.
        const waiting = async () =>
          (
            await getDb().$client.query(
              `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
            )
          ).rows.length;
        await expect.poll(waiting, { timeout: 10_000 }).toBeGreaterThan(0);
        await db.query("COMMIT");
        expect(ok(await undone)).toBe("kept");
      } finally {
        await db.query("ROLLBACK");
        db.release();
      }
      expect(await lives()).toEqual({ medication: true, entry: true });
      expect(await links()).toEqual({ tags: 1, conditions: 1 });
    },
  );

  it("refuses an Undo that names links with nobody signed in", async () => {
    const { id, lives, tagId } = await added();
    const res = await medicationService.undoAdd({ authUser: null }, id, {
      tagIds: [tagId],
      conditionIds: [],
    });
    expect(res).toMatchObject({ code: "permissions:unauthenticated" });
    expect(await lives()).toEqual({ medication: true, entry: true });
  });

  // A tag name typed in the form is a new tag of the group's: its flagged delete, after the medication's.
  it.each(["nothing", "another record's use", "a new color", "an edit of the medication"])(
    "takes back the tag the save made, after %s",
    async (since) => {
      const { owner, other, own, id, undo, lives, named, groupId, tagId } = await added();
      if (since === "another record's use") {
        const todo = ok(await todoService.create(other.ctx, { groupId, title: "Refill" }))!;
        ok(await recordTagService.link(other.ctx, { groupId, tagId, todoId: todo.id }));
      }
      if (since === "a new color") ok(await tagService.recolor(other.ctx, tagId, null));
      if (since === "an edit of the medication")
        ok(await medicationService.update(other.ctx, id, { directions: "With food" }));
      const takeBack = {
        op: "DELETE" as const,
        table: "tag",
        id: tagId,
        metadata: TAG_UNDO_ADD_METADATA,
      };
      expect(await outcomes(own, [...undo(named), takeBack])).toEqual(["applied", "applied", "applied"]);
      expect((await lives()).medication).toBe(since === "an edit of the medication");
      expect(!!ok(await tagService.getById(owner.ctx, tagId))).toBe(since !== "nothing");
    },
  );

  it("a caretaker's flagged delete takes their own unused tag, never another member's", async () => {
    const { owner, other, groupId } = await added();
    const unused = async (by: typeof owner, name: string) =>
      ok(await tagService.create(by.ctx, { groupId, name, color: null }))!.id;
    const [mine, theirs] = [await unused(other, "Mine"), await unused(owner, "Theirs")];
    const del = (id: string) => ({
      op: "DELETE" as const,
      table: "tag",
      id,
      metadata: TAG_UNDO_ADD_METADATA,
    });
    const api = clientFor(other.ctx.authUser);
    expect(await outcomes(api, [del(mine), del(theirs)])).toEqual(["applied", "applied"]);
    expect(ok(await tagService.getById(owner.ctx, mine))).toBeNull();
    expect(ok(await tagService.getById(owner.ctx, theirs))).not.toBeNull();
  });

  it("keeps it, and logs it, when the flag's links can't be read", async () => {
    const { own, id, undo, links, lives } = await added();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const flag of [
        `${MEDICATION_UNDO_ADD_METADATA}:{"tagIds":`,
        `${MEDICATION_UNDO_ADD_METADATA}:{}`,
      ]) {
        warn.mockClear();
        expect(await outcomes(own, undo(flag))).toEqual(["applied", "applied"]);
        expect(warn.mock.calls.flat().some((line) => String(line).includes(`id=${id}`))).toBe(true);
      }
    } finally {
      warn.mockRestore();
    }
    expect(await lives()).toEqual({ medication: true, entry: true });
    expect(await links()).toEqual({ tags: 1, conditions: 1 });
  });

  it("keeps it when the flag names no links: they then count as work since the add", async () => {
    const { own, undo, links, lives } = await added();
    expect(await outcomes(own, undo(MEDICATION_UNDO_ADD_METADATA))).toEqual(["applied", "applied"]);
    expect(await lives()).toEqual({ medication: true, entry: true });
    expect(await links()).toEqual({ tags: 1, conditions: 1 });
  });
});

describe("sync.upload: two members' doses for one slot", () => {
  const TZ = "America/Los_Angeles";

  const doseSetup = async (slots: { time: string }[] = [{ time: "08:00" }]) => {
    const owner = await createUser("owner");
    const caretaker = await createUser("caretaker");
    const helper = await createUser("helper");
    const { group, recipient } = await createGroup(owner, [
      { user: caretaker.user, role: "caretaker" },
      { user: helper.user, role: "caretaker" },
    ]);
    const medication = ok(
      await medicationService.create(owner.ctx, {
        groupId: group.id,
        name: "Metformin",
        strength: "500 mg",
        schedule: { type: "scheduled", slots },
      }),
    )!;
    const put = (status: "given" | "skipped", occurredAt: string, note: string, scheduledFor = "08:00") => {
      const details = { medicationId: medication.id, status, scheduledFor, note };
      return {
        op: "PUT" as const,
        table: "timeline_entry",
        id: doseSlotIdFor({ ...details, occurredAt }, { timeZone: TZ })!,
        data: {
          group_id: group.id,
          recipient_id: recipient.id,
          kind: "dose",
          occurred_at: occurredAt,
          time_zone: TZ,
          title: null,
          body: null,
          details: JSON.stringify(details),
          deleted_at: null,
        },
      };
    };
    const doses = async () =>
      ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, kinds: ["dose"], limit: 50 })).data;
    return {
      medication,
      put,
      doses,
      owner: { ...owner, api: clientFor(owner.ctx.authUser) },
      caretaker: { ...caretaker, api: clientFor(caretaker.ctx.authUser) },
      helper: { ...helper, api: clientFor(helper.ctx.authUser) },
    };
  };

  it("keeps one row, the first upload's, for the same answer", async () => {
    const { put, doses, owner, caretaker } = await doseSetup();
    const first = put("given", sqliteTime(-60_000), "from the first phone");
    const second = { ...put("given", first.data.occurred_at, "from the second phone"), id: first.id };

    expect(await upload(caretaker.api, [first])).toEqual([{ id: first.id, status: "applied" }]);
    expect(await upload(owner.api, [second])).toEqual([{ id: first.id, status: "applied" }]);

    const rows = await doses();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: first.id,
      createdBy: caretaker.user.id,
      details: { note: "from the first phone" },
    });
  });

  const undoPatch = (id: string, by: string, metadata?: string) => ({
    op: "PATCH" as const,
    table: "timeline_entry",
    id,
    data: { deleted_at: sqliteTime(0), updated_at: sqliteTime(0), updated_by: by },
    ...(metadata ? { metadata } : {}),
  });

  it("keeps A's dose when B's offline log and Undo upload as a PUT and a flagged PATCH", async () => {
    const { put, doses, owner, caretaker } = await doseSetup();
    const first = put("given", sqliteTime(-60_000), "A's dose");
    await upload(caretaker.api, [first]);

    const results = await upload(owner.api, [
      { ...put("given", first.data.occurred_at, "B's tap"), id: first.id },
      undoPatch(first.id, owner.user.id, OWN_DOSE_COPY_METADATA),
    ]);

    expect(results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(await doses()).toMatchObject([
      { id: first.id, createdBy: caretaker.user.id, deletedAt: null, details: { note: "A's dose" } },
    ]);
  });

  it("keeps A's dose when B's log and Undo upload as one PUT with deleted_at", async () => {
    const { put, doses, owner, caretaker } = await doseSetup();
    const first = put("given", sqliteTime(-60_000), "A's dose");
    await upload(caretaker.api, [first]);
    const undone = { ...put("given", first.data.occurred_at, "B's tap"), id: first.id };

    const results = await upload(owner.api, [
      { ...undone, data: { ...undone.data, deleted_at: sqliteTime(0) } },
    ]);

    expect(results).toEqual([{ id: first.id, status: "applied" }]);
    expect(await doses()).toMatchObject([
      { id: first.id, createdBy: caretaker.user.id, deletedAt: null, details: { note: "A's dose" } },
    ]);
  });

  it("leaves A's row alone on B's offline edit after a duplicate PUT", async () => {
    const { put, doses, owner, caretaker } = await doseSetup();
    const first = put("given", sqliteTime(-60_000), "A's dose");
    await upload(caretaker.api, [first]);
    const edited = JSON.stringify({ ...JSON.parse(first.data.details), note: "B's edit" });

    const results = await upload(owner.api, [
      { ...put("given", first.data.occurred_at, "B's tap"), id: first.id },
      {
        op: "PATCH" as const,
        table: "timeline_entry",
        id: first.id,
        data: { details: edited, updated_at: sqliteTime(0), updated_by: owner.user.id },
        metadata: OWN_DOSE_COPY_METADATA,
      },
    ]);

    expect(results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect((await doses())[0]).toMatchObject({ createdBy: caretaker.user.id, details: { note: "A's dose" } });
  });

  it("removes the shared dose on a deliberate Undo of a row synced to the device", async () => {
    const { put, doses, owner, caretaker } = await doseSetup();
    const first = put("given", sqliteTime(-60_000), "A's dose");
    await upload(caretaker.api, [first]);

    expect(await upload(owner.api, [undoPatch(first.id, owner.user.id)])).toEqual([
      { id: first.id, status: "applied" },
    ]);

    expect(await doses()).toEqual([]);
  });

  it("lets two simultaneous first uploads of one id both succeed, leaving one row", async () => {
    const { put, doses, owner, caretaker } = await doseSetup();
    const first = put("given", sqliteTime(-60_000), "one phone");
    const second = { ...put("given", first.data.occurred_at, "other phone"), id: first.id };

    const results = await Promise.all([upload(caretaker.api, [first]), upload(owner.api, [second])]);

    expect(results.flat().map((r) => r.status)).toEqual(["applied", "applied"]);
    const rows = await doses();
    expect(rows).toHaveLength(1);
    const winner = rows[0]!.createdBy === caretaker.user.id ? "one phone" : "other phone";
    expect(rows[0]).toMatchObject({ details: { note: winner } });
  });

  it("keeps Given and Skipped as two rows, and the earlier reads the slot", async () => {
    const { medication, put, doses, owner, caretaker } = await doseSetup();
    // Pinned to yesterday's 08:00 in the recipient's zone, not the clock: read
    // at "now", the nearest 08:00 is tomorrow's from 20:00 UTC on (B-729).
    const slotAt = zonedInstant(addDays(dayInZone(await dbNow(), TZ), -1), "08:00", TZ).getTime();
    const at = (minutes: number) => new Date(slotAt + minutes * 60_000).toISOString().replace(/Z$/, "000Z");
    const given = put("given", at(1), "gave it");
    const skipped = put("skipped", at(2), "thought it was missed");
    expect(skipped.id).not.toBe(given.id);

    await upload(caretaker.api, [skipped]);
    await upload(owner.api, [given]);

    const rows = await doses();
    expect(rows).toHaveLength(2);
    const due = dueDoses({
      lastAnswers: [],
      medications: [{ ...medication, createdAt: "2020-01-01T00:00:00.000Z", startedOn: null }],
      doses: rows.map((row) => ({
        id: row.id,
        occurredAt: new Date(row.occurredAt).toISOString(),
        details: row.details as never,
        createdBy: row.createdBy,
      })),
      now: new Date(slotAt + 10 * 60_000),
      timeZone: TZ,
      windowMinutes: 24 * 60,
    });
    expect(due.slots.find((slot) => slot.time === "08:00")?.dose?.id).toBe(given.id);
  });

  it("brings a member's own deleted round back on their Undo, with its ids, author and tags; a replayed PUT doesn't (B-1099)", async () => {
    const { medication, put, owner, caretaker } = await doseSetup([{ time: "08:00" }, { time: "20:00" }]);
    const groupId = medication.groupId;
    const passLogId = randomUUID();
    const round = [
      put("given", sqliteTime(-60 * 60_000), "With breakfast"),
      put("skipped", sqliteTime(-60 * 60_000), "Asleep", "20:00"),
    ].map((op) => {
      const details = { ...(JSON.parse(op.data.details) as object), passLogId };
      return { ...op, data: { ...op.data, details: JSON.stringify(details) } };
    });
    expect(await outcomes(caretaker.api, round)).toEqual(["applied", "applied"]);
    const tag = ok(await tagService.create(caretaker.ctx, { groupId, name: "Morning" }))!;
    ok(await recordTagService.link(caretaker.ctx, { groupId, tagId: tag.id, entryId: round[0]!.id }));
    const stored = async (id: string) =>
      ok(await timelineEntryService.getById(owner.ctx, id, { includeDeleted: true }))!;
    const before = await Promise.all(round.map((op) => stored(op.id)));

    const at = sqliteTime(0);
    const patch = (data: Record<string, unknown>) =>
      round.map((op) => ({ op: "PATCH" as const, table: "timeline_entry", id: op.id, data }));
    expect(await outcomes(caretaker.api, patch({ deleted_at: at, updated_at: at }))).toEqual([
      "applied",
      "applied",
    ]);
    expect((await stored(round[0]!.id)).details).not.toHaveProperty("note");

    // A replay of the original upload by the one who deleted it stays deleted (B-627).
    expect(await outcomes(caretaker.api, round)).toEqual(["applied", "applied"]);
    // Nor does another member's Undo bring back someone else's delete.
    const undo = round.map((op) => ({
      op: "PATCH" as const,
      table: "timeline_entry",
      id: op.id,
      data: { deleted_at: null, details: op.data.details, updated_at: sqliteTime(0) },
    }));
    expect(await outcomes(owner.api, undo)).toEqual(["applied", "applied"]);
    for (const op of round) expect((await stored(op.id)).deletedAt).not.toBeNull();

    expect(await outcomes(caretaker.api, undo)).toEqual(["applied", "applied"]);
    for (const [i, op] of round.entries()) {
      const back = await stored(op.id);
      expect(back).toMatchObject({
        id: op.id,
        deletedAt: null,
        createdBy: caretaker.user.id,
        createdAt: before[i]!.createdAt,
        occurredAt: before[i]!.occurredAt,
        details: JSON.parse(op.data.details) as object,
      });
    }
    const tags = ok(await recordTagService.listForRecord(owner.ctx, "entry", round[0]!.id)).data;
    expect(tags.map((t) => t.tagId)).toEqual([tag.id]);
  });

  describe("a retried upload after a time edit (B-726)", () => {
    const timeEdit = (id: string, by: string, occurredAt: string) => ({
      op: "PATCH" as const,
      table: "timeline_entry",
      id,
      data: { occurred_at: occurredAt, updated_at: sqliteTime(0), updated_by: by },
    });
    const storedDose = async (ownerCtx: Parameters<typeof timelineEntryService.getById>[0], id: string) =>
      ok(await timelineEntryService.getById(ownerCtx, id, { includeDeleted: true }))!;

    it("leaves the dose deleted when A retries after a time edit and a delete, with no restore", async () => {
      const { put, doses, owner, caretaker } = await doseSetup();
      // A's upload is accepted but its response is lost, so A's device keeps it queued.
      const first = put("given", sqliteTime(-60 * 60_000), "A's dose");
      expect(await upload(caretaker.api, [first])).toEqual([{ id: first.id, status: "applied" }]);
      expect(await upload(owner.api, [timeEdit(first.id, owner.user.id, sqliteTime(-30 * 60_000))])).toEqual([
        { id: first.id, status: "applied" },
      ]);
      await upload(owner.api, [undoPatch(first.id, owner.user.id)]);

      expect(await upload(caretaker.api, [first])).toEqual([{ id: first.id, status: "applied" }]);

      expect(await doses()).toEqual([]);
      expect(await storedDose(owner.ctx, first.id)).toMatchObject({ createdBy: caretaker.user.id });
    });

    it("leaves the dose deleted when A retries after a time edit, B's restore and a second delete", async () => {
      const { put, doses, owner, caretaker, helper } = await doseSetup();
      const first = put("given", sqliteTime(-60 * 60_000), "A's dose");
      await upload(caretaker.api, [first]);
      await upload(owner.api, [timeEdit(first.id, owner.user.id, sqliteTime(-30 * 60_000))]);
      await upload(helper.api, [undoPatch(first.id, helper.user.id)]);
      const restoring = { ...put("given", sqliteTime(-20 * 60_000), "B's tap"), id: first.id };
      await upload(owner.api, [restoring]);
      expect(await doses()).toMatchObject([{ id: first.id, createdBy: owner.user.id }]);
      await upload(helper.api, [undoPatch(first.id, helper.user.id)]);

      expect(await upload(caretaker.api, [first])).toEqual([{ id: first.id, status: "applied" }]);

      expect(await doses()).toEqual([]);
      // Still B's, and scrubbed: the slot stays, the note goes.
      const stored = await storedDose(owner.ctx, first.id);
      expect(stored).toMatchObject({ createdBy: owner.user.id, details: { status: "given" } });
      expect(stored.details).not.toHaveProperty("note");
    });

    it("still records a fresh log of that dose after a delete, by its author or another member", async () => {
      const { put, doses, owner, caretaker } = await doseSetup();
      const first = put("given", sqliteTime(-60 * 60_000), "A's dose");
      await upload(caretaker.api, [first]);
      await upload(owner.api, [timeEdit(first.id, owner.user.id, sqliteTime(-30 * 60_000))]);
      await upload(owner.api, [undoPatch(first.id, owner.user.id)]);

      // A's other device, which never saw the row, gives it again at its own time.
      const again = { ...put("given", sqliteTime(-10 * 60_000), "A's other phone"), id: first.id };
      await upload(caretaker.api, [again]);
      expect(await doses()).toMatchObject([
        { id: first.id, createdBy: caretaker.user.id, details: { note: "A's other phone" } },
      ]);

      await upload(caretaker.api, [undoPatch(first.id, caretaker.user.id)]);
      const theirs = { ...put("given", sqliteTime(-5 * 60_000), "B's tap"), id: first.id };
      await upload(owner.api, [theirs]);
      expect(await doses()).toMatchObject([
        { id: first.id, createdBy: owner.user.id, details: { note: "B's tap" } },
      ]);
    });
  });

  it("keeps a slot id for a dose naming a slot the medication no longer has", async () => {
    // Two devices that hadn't synced the edit gave the same dose: the id is
    // what each named when it was given, so they still converge on one row.
    const { put, doses, owner, caretaker } = await doseSetup([{ time: "20:00" }]);
    const occurredAt = sqliteTime(-60_000);
    const first = put("given", occurredAt, "from the first phone");
    const second = put("given", occurredAt, "from the second phone");
    expect(second.id).toBe(first.id);

    await upload(caretaker.api, [first]);
    await upload(owner.api, [second]);

    const rows = await doses();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      createdBy: caretaker.user.id,
      details: { note: "from the first phone" },
    });
  });
});

describe("the last answers of an interval Med time", () => {
  const NOW = new Date("2026-03-12T12:00:00Z");
  // The start of the day before `NOW`: `dueDoses` takes the doses from here on apart.
  const BEFORE = "2026-03-11T00:00:00.000Z";
  type Dose = [name: string, time: string];

  /**
   * Medications A and B every 4 hours in one Med time (B on an interval of its
   * own with `bAlone`), and these doses of them.
   */
  const world = async (
    given: Dose[],
    { from = "given", bAlone = false }: { from?: IntervalAnchor; bAlone?: boolean } = {},
  ) => {
    const owner = await createUser("owner");
    const { group } = await createGroup(owner, []);
    const timing = {
      type: "interval" as const,
      everyMinutes: 240,
      from,
      startsAt: "2026-03-01T08:00:00.000Z",
    };
    const pass = ok(
      await medicationPassService.create(owner.ctx, {
        groupId: group.id,
        name: "Comfort",
        time: "08:00",
        timing,
      }),
    )!;
    const add = async (name: string, alone = false) => {
      const row = ok(
        await medicationService.create(owner.ctx, {
          groupId: group.id,
          name,
          schedule: alone ? timing : { type: "scheduled", slots: [{ passId: pass.id }] },
        }),
      )!;
      return { ...row, createdAt: "2026-01-01T00:00:00.000Z", startedOn: null };
    };
    const a = await add("A");
    const b = await add("B", bAlone);
    const names = new Map([
      [a.id, "A"],
      [b.id, "B"],
    ]);
    for (const [name, time] of given)
      ok(
        await timelineEntryService.create(owner.ctx, {
          groupId: group.id,
          kind: "dose",
          occurredAt: `2026-03-${time}:00.000Z`,
          timeZone: "UTC",
          details: { medicationId: name === "A" ? a.id : b.id, status: "given" },
        }),
      );

    const passes = ok(await medicationPassService.list(owner.ctx, { groupId: group.id })).data;
    const medications = [a, b];
    const answers = ok(
      await timelineEntryService.lastAnswers(owner.ctx, {
        groupId: group.id,
        medications: medications.map((m) => ({ ...m, schedule: scheduleWithPasses(m.schedule, passes) })),
        before: BEFORE,
      }),
    );
    const list = ok(
      await timelineEntryService.list(owner.ctx, { groupId: group.id, kinds: ["dose"], limit: 50 }),
    );
    const all = list.data.map((row) => ({
      id: row.id,
      occurredAt: new Date(row.occurredAt).toISOString(),
      details: row.details as DueDosesInput["doses"][number]["details"],
      createdBy: row.createdBy,
    }));
    const roundsFrom = (
      lastAnswers: DueDosesInput["lastAnswers"],
      changes: DueDosesInput["changes"] = [],
    ) => {
      const doses = all.filter((d) => d.occurredAt >= BEFORE);
      const due = dueDoses({ medications, passes, doses, lastAnswers, changes, now: NOW, timeZone: "UTC" });
      return due.matched.map((s) => [s.medication.name, s.at, s.state, s.dose?.id ?? null]);
    };
    return {
      a,
      b,
      pass,
      /** The answers, as "A 10 20:00". */
      rows: answers.map(
        (d) => `${names.get(d.details.medicationId)} ${d.occurredAt.slice(8, 16).replace("T", " ")}`,
      ),
      /** The rounds read from those answers, and from every earlier dose. */
      rounds: (changes?: DueDosesInput["changes"]) => roundsFrom(answers, changes),
      fullRounds: (changes?: DueDosesInput["changes"]) =>
        roundsFrom(
          all.filter((d) => d.occurredAt < BEFORE),
          changes,
        ),
    };
  };

  // Read alone, A would go on from 20:00 and B from 23:00, and the 19:00 that answered would be lost.
  const DOSES: Dose[] = [
    ["B", "10T10:00"],
    ["B", "10T19:00"],
    ["A", "10T20:00"],
    ["A", "10T21:30"],
    ["B", "10T23:00"],
  ];

  it("gives the rounds the full history does, from the shared sure answer", async () => {
    const w = await world(DOSES);
    expect(w.rows).toEqual(["B 10 19:00", "A 10 20:00", "A 10 21:30", "B 10 23:00"]);
    expect(w.rounds()).toEqual(w.fullRounds());
    expect(w.rounds()).toContainEqual(["A", "2026-03-11T01:30:00.000Z", "overdue", null]);
  });

  it("goes on through a dose since, as the full history does", async () => {
    const w = await world([...DOSES, ["A", "11T00:30"], ["B", "11T02:00"]]);
    expect(w.rounds()).toEqual(w.fullRounds());
    expect(w.rounds()).toContainEqual(["A", "2026-03-11T04:30:00.000Z", "overdue", null]);
  });

  it("keeps the others' last answer before a lone dose of one that joined yesterday", async () => {
    const w = await world([
      ["A", "10T10:00"],
      ["A", "10T18:00"],
      ["B", "10T22:00"],
    ]);
    const joined = {
      id: randomUUID(),
      occurredAt: "2026-03-11T10:00:00.000Z",
      details: {
        medicationId: w.b.id,
        change: "changed",
        before: { schedule: { type: "asNeeded" } },
        after: { schedule: { type: "scheduled", slots: [{ passId: w.pass.id }] } },
      },
    };
    expect(w.rows).toEqual(["A 10 18:00", "B 10 22:00"]);
    expect(w.rounds([joined])).toEqual(w.fullRounds([joined]));
    expect(w.rounds([joined])).toContainEqual(["A", "2026-03-10T22:00:00.000Z", "overdue", null]);
  });

  it("reads each alone from due, and one with an interval of its own", async () => {
    const alone = ["A 10 20:00", "A 10 21:30", "B 10 23:00"];
    expect((await world(DOSES, { from: "due" })).rows).toEqual(alone);
    expect((await world(DOSES, { bAlone: true })).rows).toEqual(alone);
  });
});
