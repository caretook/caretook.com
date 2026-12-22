import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createUser, createWorld, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import {
  careGroupSchema,
  DATABASE_COUNT_KINDS,
  providerSchema,
  sessionSchema,
  timelineEntrySchema,
  todoSchema,
  userSchema,
} from "../db/schema";
import { databaseCountService, providerService, timelineEntryService, todoService } from ".";

// The database counts staff read on /admin/usage: accounts made and signed
// in, groups made, each group's items added by kind, and every account's last
// sign-in, within the period. Rows are made through the services for made-up
// people, then dated far off, and the counts are read as the change they make,
// so other files' rows in the same database never count.

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2042-05-10T12:00:00.000Z");
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY_MS).toISOString();

const report = async () => ok(await databaseCountService.summary(system, { days: 7, now: NOW }));

const signIn = (userId: string, daysAgo: number) =>
  getDb()
    .insert(sessionSchema)
    .values({
      userId,
      token: randomUUID(),
      createdAt: new Date(at(daysAgo)),
      expiresAt: new Date(NOW + 7 * DAY_MS),
    });

describe("databaseCountService.summary", () => {
  it("is for staff with usage.read only", async () => {
    const member = await createUser("counts-member");
    expect(await databaseCountService.summary(member.ctx, { days: 7 })).toMatchObject({
      code: "staff:notAllowed",
    });
  });

  it("counts accounts, sign-ins, groups and each group's items added within the period", async () => {
    const before = await report();
    const world = await createWorld({ members: ["caretaker"] });
    const quiet = await createWorld({ members: [] });
    const { owner, caretaker } = world.u;
    const { groupId } = world;

    const note = (title: string) =>
      timelineEntryService.create(owner.ctx, {
        groupId,
        kind: "note",
        title,
        occurredAt: "2026-11-17T12:00:00-08:00",
        timeZone: "America/Los_Angeles",
      });
    ok(await note("Walked to the park"));
    const old = ok(await note("Read the paper"));
    ok(await todoService.create(owner.ctx, { groupId, title: "Refill the pill box" }));
    ok(await providerService.create(owner.ctx, { groupId, type: "clinician", name: "Dr. Example" }));

    const db = getDb();
    for (const table of [timelineEntrySchema, todoSchema, providerSchema]) {
      await db
        .update(table)
        .set({ createdAt: at(1) })
        .where(eq(table.groupId, groupId));
    }
    // A day before the period's first: not counted.
    await db
      .update(timelineEntrySchema)
      .set({ createdAt: at(8) })
      .where(eq(timelineEntrySchema.id, old!.id));
    await db
      .update(careGroupSchema)
      .set({ createdAt: at(2) })
      .where(eq(careGroupSchema.id, groupId));
    await db
      .update(careGroupSchema)
      .set({ createdAt: at(9) })
      .where(eq(careGroupSchema.id, quiet.groupId));
    await db
      .update(userSchema)
      .set({ createdAt: at(1) })
      .where(eq(userSchema.id, owner.user.id));
    await signIn(caretaker.user.id, 2);
    await signIn(caretaker.user.id, 3);
    await signIn(owner.user.id, 10);

    const after = await report();
    expect(after.accountsMade - before.accountsMade).toBe(1);
    expect(after.accountsSignedIn - before.accountsSignedIn).toBe(1);
    expect(after.groupsMade - before.groupsMade).toBe(1);

    const items = Object.fromEntries(DATABASE_COUNT_KINDS.map((kind) => [kind, 0]));
    expect(after.groups.find((g) => g.id === groupId)).toEqual({
      id: groupId,
      name: "Test Family",
      total: 3,
      items: { ...items, note: 1, todo: 1, provider: 1 },
    });
    expect(after.groups.some((g) => g.id === quiet.groupId)).toBe(false);

    const account = (id: string) => after.accounts.find((a) => a.id === id);
    expect(account(caretaker.user.id)).toMatchObject({ lastSignInAt: at(2), name: "caretaker" });
    expect(account(owner.user.id)).toMatchObject({ createdAt: at(1), lastSignInAt: at(10) });
    // The latest sign-in first.
    const order = after.accounts.map((a) => a.id);
    expect(order.indexOf(caretaker.user.id)).toBeLessThan(order.indexOf(owner.user.id));
  });

  // B-3124: signing out and the session sweep delete sessions; the lasting date stays.
  it("reads an account's last sign-in after its sessions are gone, or a newer session's", async () => {
    const signedOut = await createUser("signed-out");
    const newer = await createUser("newer-session");
    const lastSignIn = (userId: string, daysAgo: number) =>
      getDb()
        .update(userSchema)
        .set({ lastSignInAt: at(daysAgo) })
        .where(eq(userSchema.id, userId));
    await lastSignIn(signedOut.user.id, 4);
    await lastSignIn(newer.user.id, 6);
    await signIn(newer.user.id, 3);

    const { accounts } = await report();
    const account = (id: string) => accounts.find((a) => a.id === id);
    expect(account(signedOut.user.id)).toMatchObject({ lastSignInAt: at(4) });
    expect(account(newer.user.id)).toMatchObject({ lastSignInAt: at(3) });
  });
});
