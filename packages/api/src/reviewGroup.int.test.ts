import { getDb } from "@caretook/data";
import { SYNC_BATCH_LIMIT } from "@caretook/data/domain";
import { describe, expect, it } from "vitest";
import { createUser } from "../../data/test/fixtures";
import { BASICS_ALLERGIES, BASICS_CONDITIONS } from "../../data/src/db/seeds/basicsGroup";
import { REVIEW_RECIPIENT, reviewGroupOps, STARTING_PASSES } from "../../data/src/db/seeds/reviewGroup";
import { fillRefusal, passIdsOf } from "../../data/src/utils/reviewAccountArgs";
import { clientFor, outcomes } from "./testing";

// The review account's made-up record (packages/data/scripts/reviewAccount.ts)
// through the real upload: a change to a table's rules that refuses a row of
// it shows here, not on the day Apple reviews the app.

/** The database's clock. */
const dbNow = async () =>
  (await getDb().$client.query<{ now: Date }>("SELECT now() AS now")).rows[0]!.now.getTime();

describe("the review account's record", () => {
  it("is taken whole by a new owner's empty group, which then counts as filled", async () => {
    const { user, ctx } = await createUser("review");
    const api = clientFor(ctx.authUser);
    const { groupId } = await api.careGroup.create(REVIEW_RECIPIENT);
    const recipient = await api.careGroup.recipient({ groupId });
    const read = async () => (await api.careGroup.export({ groupId })).groups[0]!;
    expect(fillRefusal(await read(), STARTING_PASSES)).toBeNull();

    const now = await dbNow();
    const ops = reviewGroupOps(now, {
      groupId,
      recipientId: recipient!.id,
      userId: user.id,
      startingPassIds: passIdsOf(await read()),
    });
    const refused: string[] = [];
    for (let from = 0; from < ops.length; from += SYNC_BATCH_LIMIT) {
      const batch = ops.slice(from, from + SYNC_BATCH_LIMIT);
      const answers = await outcomes(api, batch);
      batch.forEach((op, i) => answers[i] !== "applied" && refused.push(`${op.table}: ${answers[i]}`));
    }
    expect(refused).toEqual([]);

    const { tables } = await read();
    const texts = tables.noteDocumentSchema.map((row) => row.text);
    expect(texts).toContain("Fixed the porch light together. Chatty and cheerful.");
    expect(texts).toContain("Likes a short list of questions at the start of the visit.");
    expect(tables.medicationPassSchema.map((row) => row.name)).not.toContain("Morning");
    expect(tables.recipientConditionSchema).toHaveLength(BASICS_CONDITIONS.length);
    expect(tables.recipientAllergySchema).toHaveLength(BASICS_ALLERGIES.length);
    // The server's own: the repeating event's visits, and each medication's "started" on its day.
    const entries = tables.timelineEntrySchema;
    expect(entries.filter((row) => row.seriesId).length).toBeGreaterThan(3);
    const started = entries.filter((row) => row.kind === "medicationChange");
    expect(started).toHaveLength(ops.filter((op) => op.table === "medication").length);
    const oldest = Math.min(...started.map((row) => Date.parse(String(row.occurredAt))));
    expect(oldest).toBeLessThan(now - 100 * 24 * 60 * 60 * 1000);
    expect(fillRefusal(await read(), STARTING_PASSES)).toMatch(/already holds/);
  });
});
