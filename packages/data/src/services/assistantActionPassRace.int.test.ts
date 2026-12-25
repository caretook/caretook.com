import type { ServiceContext } from ".";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { getDb } from "../db";
import { doseSlotIdFor, isDoseDetails, medicationSchema } from "../db/schema";
import { zonedInstant } from "../domain/core/zonedDay";
import { isError } from "../errors";
import { assistantActionService, medicationPassService, medicationService, timelineEntryService } from ".";

// A med time given at the moment someone else answers one of its doses another
// way: a dose's id holds its answer, so the two share no id. The other answer is
// held open while the med time is given. All data is fictional.

const LA = "America/Los_Angeles";
const at = (time: string, day = "2026-06-15") => zonedInstant(day, time, LA).toISOString();
const NOW = new Date(at("12:00"));

const setup = async () => {
  const { groupId, u } = await createWorld();
  const pass = ok(
    await medicationPassService.create(u.owner.ctx, { groupId, name: "Comfort", time: "08:00" }),
  )!;
  const add = async (name: string) =>
    ok(
      await medicationService.create(
        u.owner.ctx,
        { groupId, name, schedule: { type: "scheduled", slots: [{ passId: pass.id }] } },
        { changedAt: at("09:00", "2026-06-01") },
      ),
    )!.id;
  const [lisinopril, senna] = [await add("Lisinopril"), await add("Senna")];
  // The rows too: a medication's slots start at its row.
  await getDb()
    .update(medicationSchema)
    .set({ createdAt: at("09:00", "2026-06-01") })
    .where(eq(medicationSchema.groupId, groupId));
  const run = (ctx: ServiceContext, action: Record<string, unknown>) =>
    assistantActionService.run(ctx, groupId, [action], { via: "Test Assistant", now: NOW });
  /** Lisinopril's morning dose answered another way, as a device uploads it. */
  const upload = (ctx: ServiceContext, status: "skipped" | "refused") => {
    const details = { medicationId: lisinopril, status, passId: pass.id, scheduledFor: "08:00" };
    const occurredAt = at("08:05");
    const id = doseSlotIdFor({ ...details, occurredAt }, { timeZone: LA, passTime: "08:00" })!;
    const input = { id, groupId, kind: "dose" as const, occurredAt, timeZone: LA, details };
    return timelineEntryService.upsert(ctx, input);
  };
  const log = (ctx: ServiceContext) =>
    run(ctx, { type: "logDose", medicationId: lisinopril, status: "skipped", occurredAt: at("08:05") });
  const give = () => run(u.admin.ctx, { type: "givePass", passId: pass.id, occurredAt: at("08:10") });
  const answers = async (medicationId: string) =>
    ok(await timelineEntryService.list(u.owner.ctx, { groupId, kinds: ["dose"] })).data.flatMap(
      ({ details }) =>
        isDoseDetails(details) && details.medicationId === medicationId ? [details.status] : [],
    );
  return { u, lisinopril, senna, upload, log, give, answers };
};

describe("a med time given as one of its doses is answered (B-3700)", () => {
  it.each(["skipped", "refused"] as const)("leaves a dose being uploaded as %s", async (status) => {
    const { u, lisinopril, senna, upload, give, answers } = await setup();
    const { first, second } = await racing((tx) => upload({ ...u.caretaker.ctx, tx }, status), give);
    ok(first);
    ok(second);
    expect(await answers(lisinopril)).toEqual([status]);
    expect(await answers(senna)).toEqual(["given"]);
  });

  it("leaves a dose an assistant is logging as skipped", async () => {
    const { u, lisinopril, senna, log, give, answers } = await setup();
    const { first, second } = await racing((tx) => log({ ...u.caretaker.ctx, tx }), give);
    expect(isError(first)).toBe(false);
    ok(second);
    expect(await answers(lisinopril)).toEqual(["skipped"]);
    expect(await answers(senna)).toEqual(["given"]);
  });
});
