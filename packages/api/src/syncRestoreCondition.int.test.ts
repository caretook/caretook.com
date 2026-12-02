import type { KeptSummary } from "@caretook/data/domain";

import { careRecipientService, getDb, providerService, recipientConditionService } from "@caretook/data";
import { keptSummariesMetadata } from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../data/test/fixtures";
import { clientFor, outcomes, patchOp, rejection, sqliteTime } from "./testing";

// sync.upload of an Undo of one's own condition delete: the PATCH clearing
// `deleted_at` brings the condition back with the words the device kept, and
// its metadata (the change entries the device kept) puts the wording of its
// history back, only on the entries the delete stripped.

const ADDED_AT = "2026-11-17T10:00:00.000Z";
const CHANGED_AT = "2026-11-17T11:00:00.000Z";
const RESOLVED_AT = "2026-11-17T12:00:00.000Z";

const query = async (text: string, params: unknown[] = []) => getDb().$client.query(text, params);

/** A condition with three change entries (added, changed, resolved), written by the admin. */
const conditionWithHistory = async (
  w: { u: { admin: { ctx: Parameters<typeof recipientConditionService.create>[0] } }; group: { id: string } },
  name: string,
) => {
  const ctx = w.u.admin.ctx;
  const condition = ok(
    await recipientConditionService.create(
      ctx,
      { groupId: w.group.id, name, sinceYear: 2019, note: "Left knee" },
      { changedAt: ADDED_AT },
    ),
  )!;
  ok(
    await recipientConditionService.update(
      ctx,
      condition.id,
      { note: "Both knees" },
      { changedAt: CHANGED_AT },
    ),
  );
  ok(await recipientConditionService.resolve(ctx, condition.id, { changedAt: RESOLVED_AT }));
  return condition;
};

/** A condition's change entries, live or deleted, oldest first, as stored. */
const entriesOf = async (conditionId: string) =>
  (
    await query(
      `SELECT id, details, created_by, updated_by, occurred_at, deleted_at FROM timeline_entry
        WHERE kind = 'conditionChange' AND details->>'conditionId' = $1 ORDER BY occurred_at`,
      [conditionId],
    )
  ).rows as {
    id: string;
    details: Record<string, unknown>;
    created_by: string;
    updated_by: string;
    occurred_at: Date;
    deleted_at: Date | null;
  }[];

/** What the device keeps before its delete: the live entries, newest first. */
const keptOf = async (conditionId: string): Promise<KeptSummary[]> =>
  (await entriesOf(conditionId)).reverse().map(({ id, details }) => ({ id, details }));

const deleteOp = (id: string) =>
  patchOp("recipient_condition", id, { deleted_at: sqliteTime(), updated_at: sqliteTime() });

const undoOp = (id: string, name: string, metadata: string | null) => ({
  ...patchOp("recipient_condition", id, {
    deleted_at: null,
    name,
    note: "Both knees",
    since_year: "2019",
    since_month: null,
    diagnosed_by_id: null,
    updated_at: sqliteTime(),
  }),
  metadata,
});

describe("sync.upload: an Undo of one's own condition delete", () => {
  it("brings the condition back with its content and clears No known conditions; another member's is applied, unwritten", async () => {
    const w = await createWorld();
    const { u, group, recipient } = w;
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);
    const doctor = ok(
      await providerService.create(u.caretaker.ctx, {
        groupId: group.id,
        type: "clinician",
        name: "Dr. Iva Lune",
      }),
    )!;
    const condition = ok(
      await recipientConditionService.create(u.caretaker.ctx, {
        groupId: group.id,
        name: "Osteoarthritis",
        sinceYear: 2019,
        sinceMonth: 4,
        note: "Left knee",
        diagnosedById: doctor.id,
      }),
    )!;
    const stored = async () =>
      ok(await recipientConditionService.getById(u.owner.ctx, condition.id, { includeDeleted: true }))!;
    const noKnown = async () =>
      ok(await careRecipientService.getById(u.owner.ctx, recipient.id))?.noKnownConditionsAt ?? null;

    expect(await outcomes(caretaker, [deleteOp(condition.id)])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({ name: "", note: null, diagnosedById: null, sinceYear: null });
    ok(await recipientConditionService.setNoKnownConditions(u.owner.ctx, recipient.id, ADDED_AT));
    // The diagnosing provider is deleted meanwhile: it stays linked.
    ok(await providerService.remove(u.caretaker.ctx, doctor.id));

    const undo = patchOp("recipient_condition", condition.id, {
      deleted_at: null,
      name: "Osteoarthritis",
      note: "Left knee",
      since_year: "2019",
      since_month: "4",
      diagnosed_by_id: doctor.id,
      updated_at: sqliteTime(),
    });
    expect(await outcomes(admin, [undo])).toEqual(["applied"]);
    expect((await stored()).deletedAt).not.toBeNull();
    expect(await noKnown()).not.toBeNull();

    expect(await outcomes(caretaker, [undo])).toEqual(["applied"]);
    expect(await stored()).toMatchObject({
      deletedAt: null,
      name: "Osteoarthritis",
      note: "Left knee",
      sinceYear: 2019,
      sinceMonth: 4,
      status: "active",
      diagnosedById: doctor.id,
      createdBy: u.caretaker.user.id,
      updatedBy: u.caretaker.user.id,
    });
    expect(await noKnown()).toBeNull();
  });

  it("puts the kept history back only on the condition's stripped entries", async () => {
    const w = await createWorld();
    const other = await createWorld();
    const { u } = w;
    const caretaker = clientFor(u.caretaker.ctx.authUser);
    const admin = clientFor(u.admin.ctx.authUser);

    const gout = await conditionWithHistory(w, "Gout");
    const asthma = await conditionWithHistory(w, "Asthma");
    const elsewhere = await conditionWithHistory(other, "Gout");
    const kept = await keptOf(gout.id);
    const [resolvedKept, changedKept, addedKept] = kept;
    const [addedId, changedId, resolvedId] = [addedKept!.id, changedKept!.id, resolvedKept!.id];
    const asthmaKept = await keptOf(asthma.id);
    const elsewhereKept = await keptOf(elsewhere.id);

    expect(await outcomes(caretaker, [deleteOp(gout.id), deleteOp(asthma.id)])).toEqual([
      "applied",
      "applied",
    ]);
    ok(await recipientConditionService.remove(other.u.admin.ctx, elsewhere.id));
    const before = await entriesOf(gout.id);
    expect(before.map((e) => e.details)).toEqual([
      { conditionId: gout.id, conditionName: "", change: "added" },
      { conditionId: gout.id, conditionName: "", change: "changed" },
      { conditionId: gout.id, conditionName: "", change: "resolved" },
    ]);

    // The resolved entry deleted since (stripped, but not live).
    await query(`UPDATE timeline_entry SET deleted_at = now() WHERE id = $1`, [resolvedId]);
    // An entry of Gout's not stripped as the delete leaves it.
    const unstrippedId = randomUUID();
    await query(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, time_zone, details, created_by, updated_by)
       SELECT $1, group_id, recipient_id, kind, occurred_at, time_zone, $2::jsonb, created_by, updated_by
         FROM timeline_entry WHERE id = $3`,
      [
        unstrippedId,
        JSON.stringify({ conditionId: gout.id, conditionName: "Gout (typed)", change: "changed" }),
        changedId,
      ],
    );
    const unstripped = await entriesOf(gout.id).then((es) => es.find((e) => e.id === unstrippedId)!);

    const payload: KeptSummary[] = [
      resolvedKept!,
      // Names another condition: the entry still names Gout.
      { id: changedId, details: { ...changedKept!.details, conditionId: asthma.id } },
      // Its change differs from the stored one.
      { id: addedId, details: { ...addedKept!.details, change: "reactivated" } },
      { id: unstrippedId, details: { ...changedKept!.details, conditionName: "Gout" } },
      // Another condition's, and another group's, entries.
      ...asthmaKept,
      ...elsewhereKept,
    ];
    const metadata = keptSummariesMetadata(payload);

    // Another member's Undo writes no history.
    expect(await outcomes(admin, [undoOp(gout.id, "Gout", metadata)])).toEqual(["applied"]);
    const detailsById = async () =>
      Object.fromEntries((await entriesOf(gout.id)).map((e) => [e.id, e.details]));
    const untouched = await detailsById();
    expect(untouched).toEqual({
      ...Object.fromEntries(before.map((e) => [e.id, e.details])),
      [unstrippedId]: unstripped.details,
    });

    expect(await outcomes(caretaker, [undoOp(gout.id, "Gout", metadata)])).toEqual(["applied"]);
    expect(ok(await recipientConditionService.getById(u.owner.ctx, gout.id))).toMatchObject({ name: "Gout" });

    const after = Object.fromEntries((await entriesOf(gout.id)).map((e) => [e.id, e]));
    const beforeById = Object.fromEntries(before.map((e) => [e.id, e]));
    // The changed entry: its wording back, still Gout's, author and time unchanged, updated by the actor.
    expect(after[changedId]!.details).toEqual({ ...changedKept!.details, conditionId: gout.id });
    expect(after[changedId]!.details.conditionName).toBe("Gout");
    expect(after[changedId]).toMatchObject({
      created_by: u.admin.user.id,
      updated_by: u.caretaker.user.id,
      occurred_at: beforeById[changedId]!.occurred_at,
    });
    // The others stay as they were.
    expect(after[addedId]!.details).toEqual(beforeById[addedId]!.details);
    expect(after[addedId]!.updated_by).toBe(beforeById[addedId]!.updated_by);
    expect(after[resolvedId]!.details).toEqual(beforeById[resolvedId]!.details);
    expect(after[resolvedId]!.deleted_at).not.toBeNull();
    expect(after[unstrippedId]!.details).toEqual(unstripped.details);
    expect((await entriesOf(asthma.id)).every((e) => e.details.conditionName === "")).toBe(true);
    expect((await entriesOf(elsewhere.id)).every((e) => e.details.conditionName === "")).toBe(true);
    // Every entry the restore touched is still Gout's.
    expect(Object.values(after).every((e) => e.details.conditionId === gout.id)).toBe(true);
  });

  it("still brings the condition back when its metadata is malformed, a NUL included, and writes no history", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const notJson = await conditionWithHistory(w, "Gout");
    const withNul = await conditionWithHistory(w, "Asthma");
    const nulKept = (await keptOf(withNul.id)).map(({ id, details }) => ({
      id,
      details: { ...details, conditionName: "Asthma\u0000" },
    }));

    expect(await outcomes(caretaker, [deleteOp(notJson.id), deleteOp(withNul.id)])).toEqual([
      "applied",
      "applied",
    ]);
    expect(
      await outcomes(caretaker, [
        undoOp(notJson.id, "Gout", "{not json"),
        undoOp(withNul.id, "Asthma", keptSummariesMetadata(nulKept)),
      ]),
    ).toEqual(["applied", "applied"]);

    for (const [condition, name] of [
      [notJson, "Gout"],
      [withNul, "Asthma"],
    ] as const) {
      expect(ok(await recipientConditionService.getById(w.u.owner.ctx, condition.id))).toMatchObject({
        name,
      });
      expect((await entriesOf(condition.id)).every((e) => e.details.conditionName === "")).toBe(true);
    }
  });

  it("takes long metadata only on a condition's PATCH", async () => {
    const w = await createWorld();
    const caretaker = clientFor(w.u.caretaker.ctx.authUser);
    const condition = ok(
      await recipientConditionService.create(w.u.caretaker.ctx, { groupId: w.group.id, name: "Gout" }),
    )!;
    const long = "x".repeat(65);

    expect(
      await outcomes(caretaker, [
        { ...patchOp("recipient_condition", condition.id, { note: "Flares in winter" }), metadata: long },
      ]),
    ).toEqual(["applied"]);
    const refused = await rejection(
      caretaker.sync.upload({
        ops: [{ ...patchOp("todo", randomUUID(), { title: "Call the pharmacy" }), metadata: long }],
      }),
    );
    expect(refused.code).toBe("BAD_REQUEST");
  });
});
