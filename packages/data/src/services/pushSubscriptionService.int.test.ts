import type { StaffDevice } from "../domain/admin/staffPushRules";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, ok, system } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import { pushSubscriptionSchema } from "../db/schema";
import { TELL_AGAIN_MS } from "../domain/admin/staffPushRules";
import { isError } from "../errors";
import { accountDeletionService, pushSubscriptionService } from ".";

// Whose device a push address is. Every address and key here is made up, and
// nothing is sent.

type Person = Awaited<ReturnType<typeof createUser>>;

let admin: Person;
let support: Person;
beforeAll(async () => {
  admin = await createUser("push-admin", "admin");
  support = await createUser("push-support", "support");
});

const madeUpDevice = (key = "B"): StaffDevice => ({
  endpoint: `https://web.push.apple.com/fictional-${randomUUID()}`,
  keys: { p256dh: key.repeat(87), auth: key.repeat(22) },
});

const { turnOn, turnOff, find, drop } = pushSubscriptionService;
const rowsAt = (endpoint: string) =>
  getDb().select().from(pushSubscriptionSchema).where(eq(pushSubscriptionSchema.endpoint, endpoint));
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

describe("pushSubscriptionService", () => {
  it("turns a staff member's device on, finds it, and turns it off", async () => {
    for (const { user, ctx } of [admin, support]) {
      const device = madeUpDevice();
      const before = Date.now();
      const { id } = ok(await turnOn(ctx, device));
      const found = ok(await find(ctx, device.endpoint));
      expect(found).toMatchObject({ id, userId: user.id, ...device.keys });
      for (const toldAt of [found!.problemReportsToldAt, found!.inviteRequestsToldAt]) {
        expect(Date.parse(toldAt)).toBeGreaterThanOrEqual(before - TELL_AGAIN_MS);
        expect(Date.parse(toldAt)).toBeLessThanOrEqual(Date.now() - TELL_AGAIN_MS);
      }
      expect(await turnOff(ctx, device.endpoint)).toBeNull();
      expect(await find(ctx, device.endpoint)).toBeNull();
      expect(await rowsAt(device.endpoint)).toEqual([]);
    }
  });

  it("gives a device to whoever turned it on last, with its new keys and told times", async () => {
    const device = madeUpDevice();
    ok(await turnOn(admin.ctx, device));
    const old = "2026-01-01T00:00:00Z";
    await getDb()
      .update(pushSubscriptionSchema)
      .set({ problemReportsToldAt: old, inviteRequestsToldAt: old })
      .where(eq(pushSubscriptionSchema.endpoint, device.endpoint));

    const { keys } = madeUpDevice("C");
    const before = Date.now();
    ok(await turnOn(support.ctx, { ...device, keys }));
    expect(await find(admin.ctx, device.endpoint)).toBeNull();
    const rows = await rowsAt(device.endpoint);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: support.user.id, updatedBy: support.user.id, ...keys });
    for (const toldAt of [rows[0]!.problemReportsToldAt, rows[0]!.inviteRequestsToldAt])
      expect(Date.parse(toldAt)).toBeGreaterThanOrEqual(before - TELL_AGAIN_MS);
  });

  it("never finds or turns off another's device", async () => {
    const device = madeUpDevice();
    ok(await turnOn(support.ctx, device));
    expect(await find(admin.ctx, device.endpoint)).toBeNull();
    expect(await turnOff(admin.ctx, device.endpoint)).toBeNull();
    expect(await find(support.ctx, device.endpoint)).not.toBeNull();
  });

  it("refuses a member, someone signed out, and the system, which has no device", async () => {
    const member = await createUser("push-member");
    const device = madeUpDevice();
    for (const ctx of [member.ctx, { authUser: null }, system]) {
      expect(codeOf(await turnOn(ctx, device))).toBe("staff:notAllowed");
      expect(codeOf(await find(ctx, device.endpoint))).toBe("staff:notAllowed");
      expect(codeOf(await turnOff(ctx, device.endpoint))).toBe("staff:notAllowed");
    }
    expect(await rowsAt(device.endpoint)).toEqual([]);
  });

  it("stores no address that isn't a push service's", async () => {
    const endpoint = `https://example.com/${randomUUID()}`;
    const refused = await turnOn(admin.ctx, { ...madeUpDevice(), endpoint });
    expect(codeOf(refused)).toBe("pushSubscriptionService:invalid");
    expect(await rowsAt(endpoint)).toEqual([]);
  });

  it("drops only the device named", async () => {
    const [gone, kept] = [madeUpDevice(), madeUpDevice()];
    const { id } = ok(await turnOn(admin.ctx, gone));
    ok(await turnOn(admin.ctx, kept));
    expect(await drop(id)).toBeNull();
    expect(await find(admin.ctx, gone.endpoint)).toBeNull();
    expect(await find(admin.ctx, kept.endpoint)).not.toBeNull();
  });

  it("removes a device with its account", async () => {
    const leaver = await createUser("push-leaver", "support");
    const device = madeUpDevice();
    ok(await turnOn(leaver.ctx, device));
    ok(
      await withTransaction((tx) =>
        accountDeletionService.deleteAccount(tx, { userId: leaver.user.id, actorId: null }),
      ),
    );
    expect(await rowsAt(device.endpoint)).toEqual([]);
  });
});
