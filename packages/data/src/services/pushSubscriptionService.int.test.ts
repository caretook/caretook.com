import type { StaffDevice } from "../domain/admin/staffPushRules";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, ok, system } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import { pushSubscriptionSchema, sessionSchema } from "../db/schema";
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

const NOW = Date.parse("2026-12-01T12:00:00Z");
/** Told up to 10 minutes before NOW. */
const TOLD = Date.parse("2026-12-01T11:50:00Z");

const { turnOn, turnOff, find, drop, alsoReminds } = pushSubscriptionService;
const rowsAt = (endpoint: string) =>
  getDb().select().from(pushSubscriptionSchema).where(eq(pushSubscriptionSchema.endpoint, endpoint));
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

describe("pushSubscriptionService", () => {
  it("turns a staff member's device on, finds it, and turns it off", async () => {
    for (const { user, ctx } of [admin, support]) {
      const device = madeUpDevice();
      const { id } = ok(await turnOn(ctx, device, { now: NOW }));
      const found = ok(await find(ctx, device.endpoint));
      expect(found).toMatchObject({ id, userId: user.id, ...device.keys });
      expect(Date.parse(found!.problemReportsToldAt)).toBe(TOLD);
      expect(Date.parse(found!.inviteRequestsToldAt)).toBe(TOLD);
      expect(await turnOff(ctx, device.endpoint)).toBeNull();
      expect(await find(ctx, device.endpoint)).toBeNull();
      expect(await rowsAt(device.endpoint)).toEqual([]);
    }
  });

  it("gives a device to whoever turned it on last, with its new keys and told times", async () => {
    const device = madeUpDevice();
    ok(await turnOn(admin.ctx, device, { now: NOW - 3_600_000 }));
    const { keys } = madeUpDevice("C");
    ok(await turnOn(support.ctx, { ...device, keys }, { now: NOW }));
    expect(await find(admin.ctx, device.endpoint)).toBeNull();
    const rows = await rowsAt(device.endpoint);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: support.user.id, updatedBy: support.user.id, ...keys });
    expect(Date.parse(rows[0]!.problemReportsToldAt)).toBe(TOLD);
    expect(Date.parse(rows[0]!.inviteRequestsToldAt)).toBe(TOLD);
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

describe("a member's devices, for event reminders", () => {
  const { register, keep, reminderStatus, turnOffReminders, reminderDevicesOf, withReminderDevices } =
    pushSubscriptionService;

  /** A member signed in: a real session row, so a device can go with it. */
  const signedIn = async (person: Person) => {
    const sessionId = randomUUID();
    await getDb()
      .insert(sessionSchema)
      .values({
        id: sessionId,
        userId: person.user.id,
        token: `fictional-${sessionId}`,
        expiresAt: new Date("2099-01-01T00:00:00Z"),
      });
    return { sessionId, ctx: { authUser: { ...person.ctx.authUser, sessionId } } };
  };
  const iPhone = () => ({
    kind: "apns" as const,
    token: randomUUID().replaceAll("-", "").repeat(2),
    environment: "sandbox" as const,
  });
  const android = () => ({ kind: "fcm" as const, token: `fictional:${randomUUID()}${"x".repeat(40)}` });
  const browser = () => ({ kind: "web" as const, ...madeUpDevice() });
  const keyOf = (d: { kind: "apns" | "fcm"; token: string }) => ({ kind: d.kind, token: d.token });

  it("turns reminders on for a browser, an Android phone and an iPhone, and off again", async () => {
    const member = await createUser("push-reminders");
    const { ctx } = await signedIn(member);
    const phone = iPhone();
    const other = android();
    const web = browser();
    for (const d of [phone, other, web]) ok(await register(ctx, d));
    expect(ok(await reminderStatus(ctx, keyOf(phone)))).toBe(true);
    expect(ok(await reminderStatus(ctx, { kind: "web", endpoint: web.endpoint }))).toBe(true);
    const devices = ok(await reminderDevicesOf(member.user.id));
    expect(devices.map((d) => d.kind).sort()).toEqual(["apns", "fcm", "web"]);
    expect(devices.find((d) => d.kind === "apns")).toMatchObject({
      token: phone.token,
      apnsEnvironment: "sandbox",
    });

    expect(await turnOffReminders(ctx, keyOf(phone))).toBeNull();
    expect(ok(await reminderStatus(ctx, keyOf(phone)))).toBe(false);
    expect(ok(await reminderDevicesOf(member.user.id))).toHaveLength(2);
    expect(ok(await withReminderDevices([member.user.id, admin.user.id]))).toEqual(new Set([member.user.id]));
  });

  it("keeps a device's new token while reminders are on, and refuses one that arrives after they were turned off", async () => {
    const { ctx } = await signedIn(await createUser("push-keep"));
    const [first, second, late] = [android(), android(), android()];
    ok(await register(ctx, first));
    expect(ok(await keep(ctx, second))).toBe(true);
    // A save under way when the switch goes off: the switch waits for it, then ends it.
    let commit = () => undefined as void;
    const held = new Promise<void>((resolve) => (commit = resolve));
    let written = () => undefined as void;
    const wrote = new Promise<void>((resolve) => (written = resolve));
    const saving = withTransaction(async (tx) => {
      const kept = await keep({ ...ctx, tx }, late);
      written();
      await held;
      return kept;
    });
    await wrote;
    const off = turnOffReminders(ctx, keyOf(late));
    commit();
    expect(ok(await saving)).toBe(true);
    expect(await off).toBeNull();
    expect(ok(await reminderStatus(ctx, keyOf(late)))).toBe(false);

    // Sent before the switch went off, landing after it.
    expect(ok(await keep(ctx, late))).toBe(false);
    expect(ok(await reminderStatus(ctx, keyOf(late)))).toBe(false);
    // The next press turns them on again, and saves are kept from then on.
    ok(await register(ctx, late));
    expect(ok(await keep(ctx, late))).toBe(true);
    expect(ok(await reminderStatus(ctx, keyOf(late)))).toBe(true);
  });

  it("removes a device when the sign-in that turned it on ends", async () => {
    const member = await createUser("push-signout");
    const { ctx, sessionId } = await signedIn(member);
    ok(await register(ctx, android()));
    await getDb().delete(sessionSchema).where(eq(sessionSchema.id, sessionId));
    expect(ok(await reminderDevicesOf(member.user.id))).toEqual([]);
  });

  it("never shows or changes another's device; one turned on again is the new person's alone", async () => {
    const first = await signedIn(await createUser("push-first"));
    const secondPerson = await createUser("push-second");
    const second = await signedIn(secondPerson);
    const phone = iPhone();
    ok(await register(first.ctx, phone));
    expect(ok(await reminderStatus(second.ctx, keyOf(phone)))).toBe(false);
    expect(await turnOffReminders(second.ctx, keyOf(phone))).toBeNull();
    expect(ok(await reminderStatus(first.ctx, keyOf(phone)))).toBe(true);

    ok(await register(second.ctx, phone));
    expect(ok(await reminderStatus(first.ctx, keyOf(phone)))).toBe(false);
    const rows = await getDb()
      .select()
      .from(pushSubscriptionSchema)
      .where(eq(pushSubscriptionSchema.token, phone.token));
    expect(rows).toMatchObject([{ userId: secondPerson.user.id, sessionId: second.sessionId, staff: false }]);
  });

  it("keeps a browser that is both a staff device and a reminder device until both are off", async () => {
    const { ctx } = await signedIn(admin);
    const web = browser();
    ok(await turnOn(admin.ctx, web));
    ok(await register(ctx, web));
    expect(await rowsAt(web.endpoint)).toMatchObject([{ staff: true, reminders: true }]);
    expect(await turnOff(admin.ctx, web.endpoint)).toBeNull();
    expect(await find(admin.ctx, web.endpoint)).toBeNull();
    expect(ok(await reminderStatus(ctx, { kind: "web", endpoint: web.endpoint }))).toBe(true);
    expect(ok(await alsoReminds(admin.ctx, web.endpoint))).toBe(true);
    expect(await turnOffReminders(ctx, { kind: "web", endpoint: web.endpoint })).toBeNull();
    expect(ok(await alsoReminds(admin.ctx, web.endpoint))).toBe(false);
    expect(await rowsAt(web.endpoint)).toEqual([]);
  });

  it("keeps a staff device when the sign-in that turned reminders on it ends, whichever came first", async () => {
    const endSignIn = (sessionId: string) =>
      getDb().delete(sessionSchema).where(eq(sessionSchema.id, sessionId));
    const [staffFirst, remindersFirst, staffOff] = [browser(), browser(), browser()];
    const { ctx, sessionId } = await signedIn(admin);
    ok(await turnOn(ctx, staffFirst));
    ok(await register(ctx, staffFirst));
    ok(await register(ctx, remindersFirst));
    ok(await turnOn(ctx, remindersFirst));
    // Staff notifications ended: a reminder device alone, tied to the sign-in again.
    ok(await turnOn(ctx, staffOff));
    ok(await register(ctx, staffOff));
    expect(await turnOff(ctx, staffOff.endpoint)).toBeNull();
    await endSignIn(sessionId);
    expect(await rowsAt(staffFirst.endpoint)).toHaveLength(1);
    expect(await rowsAt(remindersFirst.endpoint)).toHaveLength(1);
    expect(await rowsAt(staffOff.endpoint)).toEqual([]);
  });

  it("refuses someone signed out, a call with no sign-in to tie it to, and a malformed token", async () => {
    const member = await createUser("push-refused");
    expect(codeOf(await register({ authUser: null }, android()))).toBe("permissions:unauthenticated");
    expect(codeOf(await register(member.ctx, android()))).toBe("pushSubscriptionService:invalid");
    const { ctx } = await signedIn(member);
    expect(codeOf(await register(ctx, { kind: "apns", token: "not-hex", environment: "sandbox" }))).toBe(
      "pushSubscriptionService:invalid",
    );
  });
});
