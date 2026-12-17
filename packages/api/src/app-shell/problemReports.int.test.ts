import { getDb } from "@caretook/data";
import { DEV_SUPPORT_EMAIL, setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { createUserLimits, USER_LIMITS } from "../rateLimit";
import { clientFor, codeOf, rejection } from "../testing";

// problemReports.send through the router: stored, the team's email queued
// once and holding no words, a repeat, signed out, and the hourly limit.
// Reports are made up and hold no health detail.

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));
afterEach(() => vi.unstubAllEnvs());

const mailTo = async (to: string) => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  return sharedMemorySender().sent.filter((m) => m.to === to);
};
const outboxFor = (id: string) =>
  getDb().query.notificationOutboxSchema.findMany({
    where: (t, { eq }) => eq(t.idempotencyKey, `problemReport:${id}`),
  });
const reportRow = (id: string) =>
  getDb().query.problemReportSchema.findFirst({ where: (t, { eq }) => eq(t.id, id) });

/** The one place a send's input is built. */
const sendInput = (message: string, id = randomUUID(), attempt = 1) => ({
  id,
  attempt,
  message,
  details: {
    appVersion: "abc1234",
    screen: "groups/timeline",
    browser: "Firefox",
    os: "Android",
    online: true,
    sync: { state: "ok" as const, waiting: 0 },
    errorCodes: ["TypeError"],
  },
});

describe("problemReports.send", () => {
  it("stores the report and queues one email to the support address that holds none of it", async () => {
    const me = await createUser("pr-api-sender");
    const words = `The save button froze ${randomUUID().slice(0, 8)}`;
    const input = sendInput(words);
    expect(await clientFor(me.ctx.authUser).problemReports.send(input)).toEqual({ ok: true });

    expect(await reportRow(input.id)).toMatchObject({ userId: me.user.id, message: words });
    const outbox = await outboxFor(input.id);
    expect(outbox).toHaveLength(1);
    const [mail] = outbox;
    expect(mail).toMatchObject({
      name: "problemReport",
      recipient: DEV_SUPPORT_EMAIL,
      subject: "A problem report arrived",
    });
    const sent = (await mailTo(DEV_SUPPORT_EMAIL)).filter((m) => m.text.includes(input.id));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain(`/admin/reports/${input.id}`);
    for (const part of [
      mail!.subject,
      mail!.text,
      mail!.html,
      sent[0]!.subject,
      sent[0]!.text,
      sent[0]!.html,
    ])
      for (const secret of [words, me.user.name, me.user.email]) expect(part).not.toContain(secret);
  });

  it("names the demo in the team's email when sent from it (B-2599)", async () => {
    vi.stubEnv("APP_ENV", "demo");
    const me = await createUser("pr-api-demo");
    const input = sendInput("The demo froze");
    expect(await clientFor(me.ctx.authUser).problemReports.send(input)).toEqual({ ok: true });
    const [mail] = await outboxFor(input.id);
    expect(mail).toMatchObject({
      recipient: DEV_SUPPORT_EMAIL,
      subject: "A problem report arrived from the demo",
    });
  });

  it("queues no second email for a repeat", async () => {
    const me = await createUser("pr-api-repeat");
    const api = clientFor(me.ctx.authUser);
    const input = sendInput("It froze again");
    await api.problemReports.send(input);
    expect(await api.problemReports.send({ ...input, attempt: 2, message: "It froze again, twice" })).toEqual(
      {
        ok: true,
      },
    );
    expect(await outboxFor(input.id)).toHaveLength(1);
    expect(await reportRow(input.id)).toMatchObject({ message: "It froze again, twice" });
  });

  it("refuses a signed-out caller", async () => {
    const input = sendInput("Signed out");
    expect(await codeOf(clientFor(null).problemReports.send(input))).toBe("UNAUTHORIZED");
    expect(await reportRow(input.id)).toBeUndefined();
  });

  it("refuses the eleventh in an hour with a 429", async () => {
    const me = await createUser("pr-api-limit");
    const userLimits = createUserLimits({ enabled: true });
    const api = clientFor(me.ctx.authUser, undefined, { userLimits });
    for (let i = 0; i < USER_LIMITS.problemReport.limit; i++)
      expect(await api.problemReports.send(sendInput(`Report ${i}`))).toEqual({ ok: true });
    const refused = await rejection(api.problemReports.send(sendInput("One too many")));
    expect(refused.code).toBe("TOO_MANY_REQUESTS");
    expect(refused.status).toBe(429);
    expect(refused.data).toMatchObject({ retryAfter: USER_LIMITS.problemReport.windowMs / 1000 });
  });
});
