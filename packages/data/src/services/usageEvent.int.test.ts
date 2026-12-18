import type { UsageEvent } from "../domain/admin/usageEvents";

import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createUser, createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { usageEventSchema } from "../db/schema";
import { accountDeletionService, careGroupService, usageEventService } from ".";

// Recording usage events: stored under the caller, a resend stores nothing
// twice, a group the caller isn't in is dropped, times clamped or too old
// dropped, and the rows go with the account and with the group. The events
// are made up.

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

const opened = (set: Partial<UsageEvent> = {}): UsageEvent =>
  ({
    id: randomUUID(),
    name: "page.opened",
    at: new Date(NOW - 60_000).toISOString(),
    release: "abc1234",
    fields: { screen: "groups/timeline" },
    ...set,
  }) as UsageEvent;

const rowsOf = (ids: string[]) =>
  getDb().select().from(usageEventSchema).where(inArray(usageEventSchema.id, ids));
const rowOf = async (id: string) => (await rowsOf([id]))[0];

describe("usageEventService.record", () => {
  it("stores a batch under the caller, and a resend stores nothing again", async () => {
    const ana = await createUser("ue-ana");
    const events = [
      opened(),
      opened({
        name: "jot.saved",
        fields: {
          mode: "parsed",
          parts: "two",
          kinds: ["vital", "note"],
          kindChanged: false,
          noteFallback: false,
          seconds: "under15",
        },
      } as Partial<UsageEvent>),
    ];
    expect(ok(await usageEventService.record(ana.ctx, { events, now: NOW }))).toEqual({ stored: 2 });
    expect(ok(await usageEventService.record(ana.ctx, { events, now: NOW }))).toEqual({ stored: 0 });

    const rows = await rowsOf(events.map((e) => e.id));
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.userId === ana.user.id)).toBe(true);
    const saved = rows.find((r) => r.name === "jot.saved");
    expect(saved?.fields).toEqual(events[1]!.fields);
    expect(Date.parse(saved!.occurredAt)).toBe(NOW - 60_000);
    expect(Date.parse(saved!.receivedAt)).toBe(NOW);
  });

  it("keeps the caller's own group, in any case, and blanks one they aren't in", async () => {
    const world = await createWorld({ members: ["caretaker"], extras: ["outsider"] });
    const [own, shouted] = [
      opened({ groupId: world.groupId }),
      opened({ groupId: world.groupId.toUpperCase() }),
    ];
    const foreign = opened({ groupId: world.groupId });
    ok(await usageEventService.record(world.u.caretaker.ctx, { events: [own, shouted], now: NOW }));
    ok(await usageEventService.record(world.u.outsider.ctx, { events: [foreign], now: NOW }));

    expect((await rowOf(own.id))?.groupId).toBe(world.groupId);
    expect((await rowOf(shouted.id))?.groupId).toBe(world.groupId);
    expect(await rowOf(foreign.id)).toMatchObject({ userId: world.u.outsider.user.id, groupId: null });
  });

  it("stores a future event at now and drops one over 30 days old", async () => {
    const ana = await createUser("ue-time");
    const ahead = opened({ at: new Date(NOW + DAY_MS).toISOString() });
    const stale = opened({ at: new Date(NOW - 31 * DAY_MS).toISOString() });
    expect(ok(await usageEventService.record(ana.ctx, { events: [ahead, stale], now: NOW }))).toEqual({
      stored: 1,
    });
    expect(Date.parse((await rowOf(ahead.id))!.occurredAt)).toBe(NOW);
    expect(await rowOf(stale.id)).toBeUndefined();
  });

  it("rows go with a deleted account and with a deleted group", async () => {
    const world = await createWorld({ members: ["caretaker"] });
    const leaving = await createUser("ue-leaving");
    const [gone, kept] = [opened(), opened()];
    ok(await usageEventService.record(leaving.ctx, { events: [gone], now: NOW }));
    ok(await usageEventService.record(world.u.caretaker.ctx, { events: [kept], now: NOW }));
    ok(await accountDeletionService.remove(leaving.ctx, { confirmEmail: leaving.user.email }));
    expect(await rowOf(gone.id)).toBeUndefined();
    expect(await rowOf(kept.id)).toBeDefined();

    const [inGroup, outside] = [opened({ groupId: world.groupId }), opened()];
    ok(await usageEventService.record(world.u.caretaker.ctx, { events: [inGroup, outside], now: NOW }));
    ok(
      await careGroupService.remove(world.u.owner.ctx, {
        groupId: world.groupId,
        confirmName: world.group.name,
      }),
    );
    const left = await getDb()
      .select({ id: usageEventSchema.id })
      .from(usageEventSchema)
      .where(eq(usageEventSchema.userId, world.u.caretaker.user.id));
    expect(left.map((r) => r.id).sort()).toEqual([kept.id, outside.id].sort());
  });
});
