import type { PushDevice, PushMessage, PushResult } from "./webPush";

import {
  getDb,
  newError,
  problemReportSchema,
  pushSubscriptionSchema,
  pushSubscriptionService,
  userSchema,
  waitlistEntrySchema,
  waitlistService,
} from "@caretook/data";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser, ok } from "../../data/test/fixtures";
import { sweepStaffPush } from "./staffPush";

// Who is told of what, and when. Every address, key and person is made up,
// and `send` is a fake: nothing leaves the test.

type Person = Awaited<ReturnType<typeof createUser>>;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** When the devices are turned on, unless a test says otherwise. */
const START = Date.parse("2026-12-01T12:00:00Z");
const KEYS = { PUSH_VAPID_PUBLIC_KEY: "test-public", PUSH_VAPID_PRIVATE_KEY: "test-private" };
const WORDS = "The fictional blue button did nothing";

let admin: Person;
let sender: Person;
beforeAll(async () => {
  admin = await createUser("staff-push-admin", "admin");
  sender = await createUser("staff-push-sender");
});

const sent: { endpoint: string; message: PushMessage }[] = [];
let answers: Record<string, PushResult> = {};

// The check reads every device, report and entry, so each test starts with none.
beforeEach(async () => {
  sent.length = 0;
  answers = {};
  await getDb().delete(pushSubscriptionSchema);
  await getDb().delete(problemReportSchema);
  await getDb().delete(waitlistEntrySchema);
});
afterEach(() => vi.restoreAllMocks());

const send = (device: PushDevice, message: PushMessage) => {
  sent.push({ endpoint: device.endpoint, message });
  return Promise.resolve<PushResult>(answers[device.endpoint] ?? { result: "sent" });
};

/** Run the check at `at` and answer what it sent. */
const sweep = async (at: number, appEnv = "production") => {
  sent.length = 0;
  ok(await sweepStaffPush({ now: new Date(at), env: { ...KEYS, APP_ENV: appEnv }, send }));
  return [...sent];
};
const titles = (messages: typeof sent) => messages.map(({ message }) => message.title).sort();

const turnOn = async (person: Person, now = START) => {
  const endpoint = `https://web.push.apple.com/fictional-${randomUUID()}`;
  ok(
    await pushSubscriptionService.turnOn(
      person.ctx,
      { endpoint, keys: { p256dh: "B".repeat(87), auth: "B".repeat(22) } },
      { now },
    ),
  );
  return endpoint;
};

const report = async (at: number) => {
  await getDb()
    .insert(problemReportSchema)
    .values({
      userId: sender.user.id,
      message: WORDS,
      details: {
        appVersion: "abc1234",
        screen: "groups/timeline",
        browser: null,
        os: null,
        online: true,
        sync: { state: "ok", waiting: 0 },
        errorCodes: [],
      },
      createdAt: new Date(at).toISOString(),
      createdBy: sender.user.id,
      updatedBy: sender.user.id,
    });
};

const inviteRequest = async (at: number) => {
  const email = `joiner-${randomUUID().slice(0, 8)}@example.com`;
  await getDb()
    .insert(waitlistEntrySchema)
    .values({
      email,
      firstName: "Fictional Joiner",
      createdAt: new Date(at).toISOString(),
      createdBy: sender.user.id,
      updatedBy: sender.user.id,
    });
  return email;
};

/** The database's clock, in ms. */
const dbNow = async () => {
  const { rows } = await getDb().$client.query<{ ms: number }>(
    `SELECT floor(extract(epoch FROM now()) * 1000)::float8 AS ms`,
  );
  return Number(rows[0]!.ms);
};

describe("sweepStaffPush", () => {
  it("tells of a report once, and of three more within 10 minutes as one, after the 10 minutes", async () => {
    await turnOn(admin);
    await report(START);
    // Too new at first: a slower transaction could still land before it.
    expect(await sweep(START + 5 * SECOND)).toEqual([]);
    const first = START + MINUTE;
    expect(titles(await sweep(first))).toEqual(["New problem report"]);
    expect(await sweep(first + MINUTE)).toEqual([]);

    for (const minutes of [2, 3, 4]) await report(first + minutes * MINUTE);
    expect(await sweep(first + 5 * MINUTE)).toEqual([]);
    expect(await sweep(first + 9 * MINUTE)).toEqual([]);
    expect(titles(await sweep(first + 10 * MINUTE))).toEqual(["New problem report"]);
    expect(await sweep(first + 11 * MINUTE)).toEqual([]);
    expect(await sweep(first + 30 * MINUTE)).toEqual([]);
  });

  it("sends nothing when someone joins the waitlist again", async () => {
    // On the database's clock: joining again writes its time.
    const now = await dbNow();
    const email = await inviteRequest(now - HOUR);
    await turnOn(admin, now - 20 * MINUTE);
    ok(await waitlistService.joinFromDemo(email));
    expect(await sweep(now + MINUTE)).toEqual([]);
    await inviteRequest(now);
    expect(titles(await sweep(now + MINUTE))).toEqual(["New invite request"]);
  });

  it("on the demo tells only of reports, and says it is the demo", async () => {
    await turnOn(admin);
    await inviteRequest(START);
    expect(await sweep(START + MINUTE, "demo")).toEqual([]);
    await report(START);
    const [told, ...more] = await sweep(START + MINUTE, "demo");
    expect(more).toEqual([]);
    expect(told?.message).toMatchObject({ title: "New problem report", body: "On the Caretook demo" });
  });

  it("leaves what came more than 10 minutes before the device was turned on", async () => {
    await turnOn(admin);
    await report(START - 11 * MINUTE);
    expect(await sweep(START + MINUTE)).toEqual([]);
    await report(START - 9 * MINUTE);
    expect(titles(await sweep(START + MINUTE))).toEqual(["New problem report"]);
  });

  it("tells neither a disabled account nor one whose staff role was taken away", async () => {
    const support = await createUser("staff-push-support", "support");
    const disabled = await createUser("staff-push-disabled", "admin");
    const former = await createUser("staff-push-former", "support");
    const kept = [await turnOn(admin), await turnOn(support)];
    await turnOn(disabled);
    await turnOn(former);
    const change = (person: Person, set: Partial<typeof userSchema.$inferInsert>) =>
      getDb().update(userSchema).set(set).where(eq(userSchema.id, person.user.id));
    await change(disabled, { disabledAt: new Date(START).toISOString() });
    await change(former, { role: "member" });

    await report(START);
    const told = await sweep(START + MINUTE);
    expect(told.map(({ endpoint }) => endpoint).sort()).toEqual(kept.sort());
  });

  it("removes a device that is gone, and no other", async () => {
    const [gone, kept] = [await turnOn(admin), await turnOn(admin)];
    answers = { [gone]: { result: "gone" } };
    await report(START);
    expect(await sweep(START + MINUTE)).toHaveLength(2);
    const left = await getDb()
      .select({ endpoint: pushSubscriptionSchema.endpoint })
      .from(pushSubscriptionSchema);
    expect(left).toEqual([{ endpoint: kept }]);
  });

  it("tells every device once when there are more than a page holds, a page at a time", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const newestOf = vi.spyOn(pushSubscriptionService, "newestOf");
    for (let made = 0; made < 5; made++) await turnOn(admin);
    const devices = ok(await pushSubscriptionService.devicesToTell({ after: null, limit: 10 }));
    const endpoints = devices.map(({ endpoint }) => endpoint);
    // One removed from the first page must not shift the next past a device.
    const [gone, failing] = [endpoints[0]!, endpoints[1]!];
    answers = { [gone]: { result: "gone" }, [failing]: { result: "failed", status: 403 } };
    await report(START);

    let out = 0;
    let mostOut = 0;
    const slowSend = async (device: PushDevice, message: PushMessage) => {
      mostOut = Math.max(mostOut, ++out);
      await new Promise((resolve) => setImmediate(resolve));
      out--;
      return send(device, message);
    };
    const run = (at: number) =>
      sweepStaffPush({
        now: new Date(at),
        env: { ...KEYS, APP_ENV: "production" },
        send: slowSend,
        pageSize: 2,
      });

    expect(await run(START + MINUTE)).toEqual({ sent: 3, gone: 1, failed: 1 });
    expect(sent.map(({ endpoint }) => endpoint).sort()).toEqual([...endpoints].sort());
    expect(mostOut).toBe(2);
    expect(newestOf.mock.calls.map(([kind]) => kind).sort()).toEqual(["inviteRequest", "problemReport"]);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(String(errors.mock.calls[0]?.[0])).toContain("1 of 5 sends failed");

    // Only the failed one is tried again, and then no one is left to tell.
    answers = {};
    sent.length = 0;
    expect(await run(START + 2 * MINUTE)).toEqual({ sent: 1, gone: 0, failed: 0 });
    expect(sent.map(({ endpoint }) => endpoint)).toEqual([failing]);
    expect(await run(START + 3 * MINUTE)).toEqual({ sent: 0, gone: 0, failed: 0 });
  });

  it("returns a database error on a later page, still logging the failed sends before it", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const endpoint = await turnOn(admin);
    answers = { [endpoint]: { result: "failed", status: 403 } };
    await report(START);
    const broken = newError({ code: "pushSubscriptionService:query" });
    const read = pushSubscriptionService.devicesToTell;
    vi.spyOn(pushSubscriptionService, "devicesToTell").mockImplementation((page) =>
      page.after === null ? read(page) : Promise.resolve(broken),
    );
    const env = { ...KEYS, APP_ENV: "production" };
    expect(await sweepStaffPush({ now: new Date(START + MINUTE), env, send, pageSize: 1 })).toBe(broken);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(String(errors.mock.calls[0]?.[0])).toContain("1 of 1 sends failed");
  });

  it("tries a failed send again on the next run until the report is a day old, logging no address", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const endpoint = await turnOn(admin);
    answers = { [endpoint]: { result: "failed", status: 403 } };
    await report(START);
    expect(await sweep(START + MINUTE)).toHaveLength(1);
    expect(errors).toHaveBeenCalledTimes(1);
    const logged = String(errors.mock.calls[0]?.[0]);
    expect(logged).toContain("403");
    expect(logged).not.toContain(endpoint);

    answers = { [endpoint]: { result: "failed", reason: "timeout" } };
    expect(await sweep(START + 2 * MINUTE)).toHaveLength(1);
    const unanswered = String(errors.mock.calls[1]?.[0]);
    expect(unanswered).toContain("timeout x1");
    expect(unanswered).not.toContain(endpoint);
    expect(await sweep(START + 24 * HOUR)).toHaveLength(1);
    expect(await sweep(START + 24 * HOUR + MINUTE)).toEqual([]);
  });

  it("sends none of the report's words, its sender or the joiner's address", async () => {
    await turnOn(admin);
    await report(START);
    const joiner = await inviteRequest(START);
    const told = await sweep(START + MINUTE);
    expect(titles(told)).toEqual(["New invite request", "New problem report"]);
    const text = JSON.stringify(told.map(({ message }) => message));
    for (const secret of [WORDS, sender.user.id, sender.user.email, "staff-push-sender", joiner, "Joiner"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("does nothing without the push keys", async () => {
    await turnOn(admin);
    await report(START);
    const env = { APP_ENV: "production" };
    expect(await sweepStaffPush({ now: new Date(START + MINUTE), env, send })).toBeNull();
    expect(sent).toEqual([]);
  });
});
