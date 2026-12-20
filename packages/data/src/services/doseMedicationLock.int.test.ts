import type { Tx } from "../db";
import type { ServiceContext } from ".";

import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { zonedInstant } from "../domain/core/zonedDay";
import { isError } from "../errors";
import { medicationModel } from "../models";
import {
  assistantActionService,
  connectorImportService,
  connectorImportUndoService,
  medicationService,
  timelineEntryService,
} from ".";

// A dose written at the same moment its medication is deleted, alone or by the
// undo of its import: each test holds one of the two open while the other
// starts. All data is fictional.

const LA = "America/Los_Angeles";
const at = (day: string, time: string) => zonedInstant(day, time, LA).toISOString();
/** The assistant's clock, pinned, with the medication's add well before it. */
const NOW = new Date(at("2026-06-15", "12:00"));
const ADDED = at("2026-06-01", "09:00");
const TAKEN = at("2026-06-15", "08:05");
const codeOf = (res: unknown) => (isError(res) ? res.code : undefined);

/** A group with one medication, added by an import. */
const setup = async () => {
  const { groupId, u } = await createWorld();
  const daily = { type: "scheduled" as const, slots: [{ time: "08:00" }] };
  const imported = ok(
    await connectorImportService.importEach(
      u.owner.ctx,
      groupId,
      [{ kind: "medication" as const, externalId: "lisinopril" }],
      {
        clientName: "Test Assistant",
        write: async (ctx) => {
          const input = { groupId, name: "Lisinopril", schedule: daily };
          return { id: ok(await medicationService.create(ctx, input, { changedAt: ADDED }))!.id };
        },
        isLive: (_ctx, _kind, ids) => Promise.resolve(ids),
      },
    ),
  );
  const medicationId = imported.answers[0]!.id!;

  const undo = (ctx: ServiceContext) => connectorImportUndoService.undo(ctx, groupId, imported.importId!);
  const remove = (ctx: ServiceContext) => medicationService.remove(ctx, medicationId);
  /** A dose as a device uploads it. */
  const upload = (ctx: ServiceContext) =>
    timelineEntryService.upsert(ctx, {
      id: randomUUID(),
      groupId,
      kind: "dose",
      occurredAt: TAKEN,
      timeZone: LA,
      details: { medicationId, status: "given" },
    });
  /** A dose as an assistant logs it. */
  const log = (ctx: ServiceContext) =>
    assistantActionService.run(
      ctx,
      groupId,
      [{ type: "logDose", medicationId, status: "given", occurredAt: TAKEN }],
      { via: "Test Assistant", now: NOW },
    );
  const doses = async () =>
    ok(await timelineEntryService.list(u.owner.ctx, { groupId, kinds: ["dose"] })).data;
  return { groupId, u, medicationId, undo, remove, upload, log, doses };
};

describe("a dose and its medication's delete at once (B-3015)", () => {
  it("keeps an imported medication a dose being written names, when its import is undone", async () => {
    const { u, medicationId, undo, upload, doses } = await setup();
    const { first, second } = await racing(
      (tx) => upload({ ...u.caretaker.ctx, tx }),
      () => undo(u.owner.ctx),
    );
    ok(first);
    expect(ok(second).records).toMatchObject([
      { recordId: medicationId, outcome: "kept", reason: "neededBy" },
    ]);
    expect(ok(await medicationService.getById(u.owner.ctx, medicationId))).not.toBeNull();
    expect(await doses()).toHaveLength(1);
  });

  it.each(["remove", "undo"] as const)("refuses an assistant's dose while a %s is under way", async (how) => {
    const world = await setup();
    const { u, log, doses } = world;
    const { first, second } = await racing(
      async (tx: Tx): Promise<unknown> => world[how]({ ...u.owner.ctx, tx }),
      () => log(u.caretaker.ctx),
    );
    ok(first);
    expect(codeOf(second)).toBe("assistantActionService:medicationGone");
    expect(await doses()).toEqual([]);
  });

  it("finds no slot for a dose sheet's mark while its medication is being deleted", async () => {
    const { groupId, u, medicationId, remove, doses } = await setup();
    const { first, second } = await racing(
      (tx) => remove({ ...u.owner.ctx, tx }),
      () =>
        assistantActionService.logPastDoses(
          u.caretaker.ctx,
          groupId,
          [{ medicationId, day: "2026-06-14", time: "08:00", status: "given" }],
          { via: "Test Assistant", now: NOW },
        ),
    );
    ok(first);
    expect(ok(second).results).toEqual([{ outcome: "noSlot" }]);
    expect(await doses()).toEqual([]);
  });

  it("still lands a device's dose uploaded during the delete", async () => {
    const { u, remove, upload, doses } = await setup();
    const { first, second } = await racing(
      (tx) => remove({ ...u.owner.ctx, tx }),
      () => upload(u.caretaker.ctx),
    );
    ok(first);
    ok(second);
    expect(await doses()).toHaveLength(1);
  });

  it("holds no dose while its edit waits for a delete, which may remove that dose next", async () => {
    const { groupId, u, upload } = await setup();
    const { id } = ok(await upload(u.caretaker.ctx)).row!;
    const { first, second } = await racing(
      (tx) => medicationModel.lockForDoses(groupId, "exclusive", tx),
      () => timelineEntryService.update(u.caretaker.ctx, id, { occurredAt: at("2026-06-15", "07:50") }),
      async (tx) => ok(await timelineEntryService.remove({ ...u.owner.ctx, tx }, id)),
    );
    ok(first);
    expect(codeOf(second)).toBe("timelineEntryService:notFound");
  });
});
