import type * as Data from "@caretook/data";
import type { WorldUser } from "../../data/test/fixtures";
import type { ApnsTransport } from "./push/apns";

import {
  calendarSettingService,
  careGroupMemberService,
  careGroupService,
  getDb,
  isError,
  medicationPassService,
  medicationService,
  notificationOutboxSchema as outbox,
  pushSubscriptionService,
  timelineEntryModel,
  userService,
} from "@caretook/data";
import { zonedInstant } from "@caretook/data/domain";
import {
  careGroupSchema,
  memberCalendarSettingSchema,
  sessionSchema,
  userSchema,
} from "@caretook/data/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok, system } from "../../data/test/fixtures";
import { sweepDosePush } from "./dosePush";
import { deliverDue } from "./outbox";
import { DOSE_NOT_DUE } from "./push/dosePushDue";
import { createMemorySender } from "./senders";

// The dose pings' sweep on the test database: who gets which, once each, what
// stops a queued one, and what a phone is sent. Apple is a stand-in: nothing
// leaves the machine. Doses fall at 8:00 AM in Los Angeles, on a day far ahead of the
// real clock (rows are made now, and a queued one mustn't have expired). Made-up people and medications.

/** The groups whose due doses fail to load. */
const broken = vi.hoisted(() => new Set<string>());
/** Runs once the due doses are read, before anything is queued. */
const afterLoad = vi.hoisted(() => ({ run: null as (() => Promise<unknown>) | null }));
vi.mock("@caretook/data", async (importOriginal) => {
  const data = await importOriginal<typeof Data>();
  return {
    ...data,
    dueDosesService: {
      ...data.dueDosesService,
      loadDueDoses: async (...args: Parameters<typeof data.dueDosesService.loadDueDoses>) => {
        if (broken.has(args[1].groupId)) return data.newError({ code: "calendarReminderService:query" });
        const loaded = await data.dueDosesService.loadDueDoses(...args);
        await afterLoad.run?.();
        return loaded;
      },
    },
  };
});

const LA = "America/Los_Angeles";
const EIGHT = zonedInstant("2098-01-15", "08:00", LA);
const plus = (minutes: number) => new Date(EIGHT.getTime() + minutes * 60_000);
const HOUR_LATER = plus(61);

// The sweep reads every group with a dose switch on, so each test starts with none.
beforeEach(async () => {
  await getDb().delete(memberCalendarSettingSchema);
});
afterEach(() => {
  broken.clear();
  afterLoad.run = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const phoneOf = async (who: WorldUser) => {
  const sessionId = randomUUID();
  await getDb()
    .insert(sessionSchema)
    .values({
      id: sessionId,
      userId: who.user.id,
      token: `fictional-${sessionId}`,
      expiresAt: new Date("2099-01-01T00:00:00Z"),
    });
  const token = randomUUID().replaceAll("-", "").repeat(2);
  const ctx = { authUser: { ...who.ctx.authUser, sessionId } };
  ok(await pushSubscriptionService.register(ctx, { kind: "apns", token, environment: "sandbox" }));
};

/** A group of three with two medications in one 8:00 AM Med time. */
const setup = async () => {
  const ana = await createUser("ana");
  const ben = await createUser("ben");
  const cy = await createUser("cy");
  const { group, recipient } = await createGroup(ana, [
    { user: ben.user, role: "caretaker" },
    { user: cy.user, role: "viewer" },
  ]);
  const groupId = group.id;
  const pass = ok(
    await medicationPassService.create(ana.ctx, { groupId, name: "Breakfast", time: "08:00" }),
  )!;
  const medicationIds: string[] = [];
  for (const name of ["Lisinopril", "Metformin"])
    medicationIds.push(
      ok(
        await medicationService.create(ana.ctx, {
          groupId,
          name,
          schedule: { type: "scheduled", slots: [{ passId: pass.id }] },
        }),
      )!.id,
    );
  const switches = async (who: WorldUser, change: Parameters<typeof calendarSettingService.update>[2]) =>
    ok(await calendarSettingService.update(who.ctx, groupId, change));
  // Written past the service, which refuses a dose ahead of the real clock.
  const mark = async (medicationId: string, status: "given" | "skipped" | "refused") =>
    ok(
      await timelineEntryModel.create({
        ...system,
        data: {
          groupId,
          recipientId: recipient.id,
          kind: "dose",
          occurredAt: plus(5).toISOString(),
          timeZone: LA,
          details: { medicationId, status, passId: pass.id, scheduledFor: "08:00" },
        },
      } as never),
    );
  return { ana, ben, cy, groupId, medicationIds, switches, mark };
};

const sweep = async (now: Date) => {
  const res = await sweepDosePush({ now, deliver: false });
  if (isError(res)) throw new Error(String(res.code));
  return res;
};
const rowsOf = (ids: string[]) =>
  getDb().select().from(outbox).where(inArray(outbox.id, ids)).orderBy(outbox.name, outbox.id);
/** Who each row goes to and what it says. */
const said = async (ids: string[]) =>
  (await rowsOf(ids))
    .map((r) => [r.recipientUserId, r.text] as const)
    .sort((a, b) => a[1].localeCompare(b[1]));

/** A stand-in for Apple, which takes every push until told otherwise. */
const apple = () => {
  const apns = vi.fn<ApnsTransport>().mockResolvedValue({ status: 200, body: "" });
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const push = {
    web: null,
    apns: {
      p8: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      keyId: "KEY1234567",
      teamId: "TEAM123456",
    },
    fcm: null,
    transports: { apns },
  };
  return { apns, push };
};

describe("sweepDosePush", { timeout: 30_000 }, () => {
  it("sends each member only the kinds they turned on, once, emails off, a viewer included", async () => {
    const { ana, ben, cy, groupId, switches } = await setup();
    await switches(ana, { doseDueOn: true });
    await switches(cy, { doseUnmarkedOn: true });
    // Only emails: no dose pings.
    await switches(ben, { remindersOn: true });
    for (const who of [ana, ben, cy]) await phoneOf(who);

    const due = await sweep(EIGHT);
    expect(await said(due.ids)).toEqual([[ana.user.id, "Due at 8:00 AM"]]);
    expect((await sweep(plus(1))).ids).toEqual([]);

    const unmarked = await sweep(HOUR_LATER);
    expect(await said(unmarked.ids)).toEqual([[cy.user.id, "Not marked yet: 8:00 AM"]]);
    expect((await sweep(plus(62))).ids).toEqual([]);

    const [first] = await rowsOf(due.ids);
    const [second] = await rowsOf(unmarked.ids);
    expect(new Date(first!.expiresAt!).toISOString()).toBe(plus(60).toISOString());
    expect(first!.push).toEqual({
      path: `/app/groups/${groupId}/medications/schedule`,
      tag: expect.any(String) as string,
    });
    // The second replaces the first on a device that gets both.
    expect(second!.push!.tag).toBe(first!.push!.tag);
    expect(JSON.stringify([first, second])).not.toMatch(/Lisinopril|Metformin|Breakfast|Edith/);
  });

  it("puts a time, and no word of what, in what the phone is sent, in the member's language", async () => {
    const { ana, ben, switches } = await setup();
    ok(await userService.updateOwnPreferences(ben.ctx, { language: "es" }));
    for (const who of [ana, ben]) {
      await switches(who, { doseUnmarkedOn: true });
      await phoneOf(who);
    }
    const { ids } = await sweep(HOUR_LATER);
    const { apns, push } = apple();
    ok(await deliverDue({ ids, sender: createMemorySender(), push }));
    const alerts = apns.mock.calls.map(
      ([request]) => (JSON.parse(request.body) as { aps: { alert: unknown } }).aps.alert,
    );
    expect(alerts).toHaveLength(2);
    expect(alerts).toContainEqual({ title: "Caretook reminder", body: "Not marked yet: 8:00 AM" });
    expect(alerts).toContainEqual({ title: "Recordatorio de Caretook", body: "Aún sin marcar: 8:00 a.m." });
    expect((await rowsOf(ids)).map((r) => r.status)).toEqual(["sent", "sent"]);
  });

  it("pings while one dose at the moment is open, and nobody once all are answered", async () => {
    const { ana, medicationIds, switches, mark } = await setup();
    await switches(ana, { doseDueOn: true, doseUnmarkedOn: true });
    await phoneOf(ana);
    await mark(medicationIds[0]!, "given");
    expect((await sweep(plus(10))).ids).toHaveLength(1);
    await mark(medicationIds[1]!, "refused");
    expect((await sweep(HOUR_LATER)).ids).toEqual([]);
  });

  it("reads no group for members with no device, and sends former and disabled members nothing", async () => {
    const { ana, ben, cy, groupId, switches } = await setup();
    for (const who of [ana, ben, cy]) await switches(who, { doseDueOn: true });
    expect(await sweep(EIGHT)).toEqual({ groups: 0, queued: 0, ids: [] });

    await phoneOf(ben);
    await phoneOf(cy);
    const members = ok(
      await careGroupMemberService.list(ana.ctx, {
        filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: ben.user.id } },
      }),
    ).data;
    ok(await careGroupMemberService.remove(ana.ctx, members[0]!.id));
    await getDb()
      .update(userSchema)
      .set({ disabledAt: "2026-01-01T00:00:00.000Z" })
      .where(eq(userSchema.id, cy.user.id));
    expect((await sweep(EIGHT)).ids).toEqual([]);
  });

  it("queues nothing for a member whose switch went off, or who left, while the sweep was reading", async () => {
    const { ben, cy, groupId, switches } = await setup();
    for (const who of [ben, cy]) {
      await switches(who, { doseDueOn: true });
      await phoneOf(who);
    }
    afterLoad.run = async () => {
      await switches(ben, { doseDueOn: false });
      ok(await careGroupMemberService.leave(cy.ctx, groupId));
    };
    expect((await sweep(EIGHT)).ids).toEqual([]);
  });

  it("queues the pings all the same after a deadlock with an account's deletion", async () => {
    const { ana, groupId, switches } = await setup();
    await switches(ana, { doseDueOn: true });
    await phoneOf(ana);
    let deletion: Promise<unknown> = Promise.resolve();
    afterLoad.run = async () => {
      afterLoad.run = null;
      let locked = () => {};
      const accountLocked = new Promise<void>((resolve) => (locked = resolve));
      // The deletion's locks in its order, the account then the group, with the sweep's between them.
      deletion = getDb().transaction(async (tx) => {
        // Postgres ends the one that looks first: the sweep.
        await tx.execute(sql`SET LOCAL deadlock_timeout = '60s'`);
        await tx.select().from(userSchema).where(eq(userSchema.id, ana.user.id)).for("update");
        const me = (await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`)).rows[0]!.pid;
        locked();
        await vi.waitFor(
          async () => {
            const { rowCount } = await getDb().execute(
              sql`SELECT 1 FROM pg_stat_activity WHERE ${me}::int = ANY(pg_blocking_pids(pid))`,
            );
            expect(rowCount).toBeGreaterThan(0);
          },
          { timeout: 10_000, interval: 10 },
        );
        await tx.select().from(careGroupSchema).where(eq(careGroupSchema.id, groupId)).for("update");
      });
      await accountLocked;
    };
    expect((await sweep(EIGHT)).ids).toHaveLength(1);
    await deletion;
  });

  it.each(["easy_helper", "easy_viewer"] as const)(
    "sends a member moved to %s the kinds they turned on, and nothing once they're off",
    async (role) => {
      const { ana, cy, groupId, switches } = await setup();
      await switches(cy, { doseDueOn: true, doseUnmarkedOn: true });
      await phoneOf(cy);
      const [member] = ok(
        await careGroupMemberService.list(ana.ctx, {
          filter: { groupId: { type: "eq", value: groupId }, userId: { type: "eq", value: cy.user.id } },
        }),
      ).data;
      ok(await careGroupMemberService.updateRole(ana.ctx, { id: member!.id, role }));
      expect(await said((await sweep(EIGHT)).ids)).toEqual([[cy.user.id, "Due at 8:00 AM"]]);
      // Turned off with the easy role: the server takes their change too.
      await switches(cy, { doseUnmarkedOn: false });
      expect((await sweep(HOUR_LATER)).ids).toEqual([]);
    },
  );

  it("goes on past a group that fails, and answers with an error", async () => {
    const [first, second] = [await setup(), await setup()];
    for (const w of [first, second]) {
      await w.switches(w.ana, { doseDueOn: true });
      await phoneOf(w.ana);
    }
    vi.spyOn(console, "error").mockImplementation(() => {});
    // The one read first, so the other comes after it.
    const [failing, working] = [first, second].sort((a, b) => a.groupId.localeCompare(b.groupId));
    broken.add(failing!.groupId);
    expect(await sweepDosePush({ now: EIGHT, deliver: false })).toMatchObject({
      code: "dosePush:groupsFailed",
    });
    const rows = await getDb()
      .select()
      .from(outbox)
      .where(inArray(outbox.recipientUserId, [first.ana.user.id, second.ana.user.id]));
    expect(rows.map((r) => r.recipientUserId)).toEqual([working!.ana.user.id]);
  });

  describe("a queued ping", () => {
    /** Ana's queued pings of both kinds, for two moments apart. */
    const queued = async () => {
      const w = await setup();
      await w.switches(w.ben, { remindersOn: true, doseDueOn: true, doseUnmarkedOn: true });
      await phoneOf(w.ben);
      const ids = [...(await sweep(EIGHT)).ids, ...(await sweep(HOUR_LATER)).ids];
      const statuses = async () =>
        Object.fromEntries((await rowsOf(ids)).map((r) => [r.name, r.status] as const));
      expect(await statuses()).toEqual({ doseDue: "pending", doseUnmarked: "pending" });
      return { ...w, statuses };
    };

    it("stays when emails are turned off or owners keep details in, and stops with its own switch alone", async () => {
      const { ana, ben, groupId, switches, statuses } = await queued();
      await switches(ben, { remindersOn: false });
      ok(await calendarSettingService.setDetailsAllowed(ana.ctx, groupId, false));
      expect(await statuses()).toEqual({ doseDue: "pending", doseUnmarked: "pending" });
      await switches(ben, { doseDueOn: false });
      expect(await statuses()).toEqual({ doseDue: "skipped", doseUnmarked: "pending" });
      await switches(ben, { doseUnmarkedOn: false });
      expect(await statuses()).toEqual({ doseDue: "skipped", doseUnmarked: "skipped" });
    });

    it("is tried again only while a dose at its moment is open", async () => {
      const { ana, medicationIds, switches, mark } = await setup();
      await switches(ana, { doseUnmarkedOn: true });
      await phoneOf(ana);
      const { ids } = await sweep(HOUR_LATER);
      const { apns, push } = apple();
      apns.mockResolvedValue({ status: 503, body: "" });
      // The due doses are read at the clock's time; the database keeps its own.
      vi.useFakeTimers({ toFake: ["Date"], now: plus(62) });
      const tryNow = async () => {
        await getDb()
          .update(outbox)
          .set({ nextAttemptAt: sql`now()` })
          .where(inArray(outbox.id, ids));
        ok(await deliverDue({ ids, sender: createMemorySender(), push }));
        return (await rowsOf(ids)).map((r) => [r.status, r.lastError]);
      };
      await tryNow();
      await mark(medicationIds[0]!, "given");
      expect(await tryNow()).toMatchObject([["pending", expect.stringContaining("push failed")]]);
      expect(apns).toHaveBeenCalledTimes(2);

      await mark(medicationIds[1]!, "given");
      apns.mockResolvedValue({ status: 200, body: "" });
      expect(await tryNow()).toEqual([["skipped", DOSE_NOT_DUE]]);
      expect(apns).toHaveBeenCalledTimes(2);
    });

    it("stops when the member leaves", async () => {
      const { ben, groupId, statuses } = await queued();
      ok(await careGroupMemberService.leave(ben.ctx, groupId));
      expect(await statuses()).toEqual({ doseDue: "skipped", doseUnmarked: "skipped" });
    });

    it("stops when the group is deleted", async () => {
      const { ana, groupId, statuses } = await queued();
      const group = ok(await careGroupService.getById(ana.ctx, groupId))!;
      ok(await careGroupService.remove(ana.ctx, { groupId, confirmName: group.name }));
      expect(await statuses()).toEqual({ doseDue: "skipped", doseUnmarked: "skipped" });
    });
  });
});
