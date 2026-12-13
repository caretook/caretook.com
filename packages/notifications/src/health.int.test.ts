import type { ReplicationSlot } from "@caretook/data";

import {
  SYSTEM_USER,
  getDb,
  healthReadsModel,
  isError,
  jobRunModel,
  newError,
  notificationOutboxSchema as outbox,
  serverErrorCountModel,
  jobRunSchema,
  serverErrorCountSchema,
} from "@caretook/data";
import { gte, inArray, like } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FAILED_MAIL_WINDOW_MS,
  JOB_MAX_AGE_MS,
  SERVER_ERROR_LIMIT,
  SLOT_LAG_LIMIT_BYTES,
  handleHealthCheck,
} from "./health";

const secret = "fictional-health-secret-0123456789";
const MINUTE = 60_000;
// Far ahead: rows other files wrote at the real time fall outside every window.
const NOW = new Date("2099-06-01T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const KEY_PREFIX = "health-test:";

const healthySlot: ReplicationSlot = { exists: true, active: true, lagBytes: 1024 };
let slot: ReplicationSlot;

const check = (authorization: string | undefined = `Bearer ${secret}`, options: { secret?: string } = {}) =>
  handleHealthCheck(
    new Request("http://localhost/api/cron/health", { headers: authorization ? { authorization } : {} }),
    { secret, now: NOW, reads: { replicationSlot: () => Promise.resolve(slot) }, ...options },
  );

const must = <T>(value: T) => {
  if (isError(value)) throw value;
  return value;
};

const recordAll = async (now: Date) => {
  for (const name of Object.keys(JOB_MAX_AGE_MS)) must(await jobRunModel.record(name, { ok: true, now }));
};

const failedMail = async (updatedAt: Date) => {
  await getDb()
    .insert(outbox)
    .values({
      name: "testMessage",
      recipient: "someone@example.com",
      subject: "Fictional",
      html: "<p>Fictional</p>",
      text: "Fictional",
      idempotencyKey: `${KEY_PREFIX}${randomUUID()}`,
      status: "failed",
      updatedAt: updatedAt.toISOString(),
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
    });
};

beforeEach(async () => {
  slot = healthySlot;
  await recordAll(ago(MINUTE));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await getDb()
    .delete(outbox)
    .where(like(outbox.idempotencyKey, `${KEY_PREFIX}%`));
  await getDb()
    .delete(serverErrorCountSchema)
    .where(gte(serverErrorCountSchema.bucketStart, ago(60 * MINUTE).toISOString()));
  // A recorded failure outlives later successes' times: start each test without one.
  await getDb()
    .delete(jobRunSchema)
    .where(inArray(jobRunSchema.name, Object.keys(JOB_MAX_AGE_MS)));
});

describe("handleHealthCheck", () => {
  it("answers ok on a fresh, healthy state", async () => {
    const res = await check();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it.each<[string, () => Promise<void> | void]>([
    [
      "job:outbox:stale",
      async () => {
        must(await jobRunModel.record("outbox", { ok: true, now: ago(JOB_MAX_AGE_MS.outbox + MINUTE) }));
      },
    ],
    [
      "job:files:stale",
      async () => {
        must(await jobRunModel.record("files", { ok: true, now: ago(JOB_MAX_AGE_MS.files + MINUTE) }));
      },
    ],
    [
      "job:calendar:failed",
      async () => {
        must(await jobRunModel.record("calendar", { ok: false, failedSteps: ["reminders"], now: NOW }));
      },
    ],
    [
      "server-errors",
      async () => {
        for (let i = 0; i < SERVER_ERROR_LIMIT; i++)
          must(await serverErrorCountModel.record(ago(i * MINUTE)));
      },
    ],
    ["failed-mail", () => failedMail(ago(MINUTE))],
    ["slot:missing", () => void (slot = { exists: false, active: false, lagBytes: 0 })],
    ["slot:inactive", () => void (slot = { ...healthySlot, active: false })],
    ["slot:lag", () => void (slot = { ...healthySlot, lagBytes: SLOT_LAG_LIMIT_BYTES })],
  ])("names %s alone when it fails", async (name, breakIt) => {
    await breakIt();
    const res = await check();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, failing: [name] });
  });

  it("stays ok just inside the limits", async () => {
    for (let i = 0; i < SERVER_ERROR_LIMIT - 1; i++)
      must(await serverErrorCountModel.record(ago(i * MINUTE)));
    await failedMail(ago(FAILED_MAIL_WINDOW_MS + MINUTE));
    slot = { ...healthySlot, lagBytes: SLOT_LAG_LIMIT_BYTES - 1 };
    must(await jobRunModel.record("calendar", { ok: false, now: ago(2 * MINUTE) }));
    expect((await check()).status).toBe(200);
  });

  it("names a job with no run yet as stale", async () => {
    const res = await handleHealthCheck(
      new Request("http://localhost/api/cron/health", { headers: { authorization: `Bearer ${secret}` } }),
      {
        secret,
        now: NOW,
        reads: { jobRuns: () => Promise.resolve([]), replicationSlot: () => Promise.resolve(slot) },
      },
    );
    expect(await res.json()).toEqual({
      ok: false,
      failing: ["job:outbox:stale", "job:calendar:stale", "job:files:stale"],
    });
  });

  it("fails a check whose read fails, naming only the check", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handleHealthCheck(
      new Request("http://localhost/api/cron/health", { headers: { authorization: `Bearer ${secret}` } }),
      {
        secret,
        now: NOW,
        reads: {
          serverErrorsSince: () => Promise.resolve(newError({ code: "serverErrorCountModel:since" })),
          replicationSlot: () => Promise.reject(new Error("connection refused")),
        },
      },
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, failing: ["server-errors", "slot:missing"] });
    expect(logged).toHaveBeenCalled();
  });

  it("refuses every call with 503 when no secret is configured", async () => {
    const res = await check(`Bearer ${secret}`, { secret: " " });
    expect(res.status).toBe(503);
    expect(await res.json()).not.toHaveProperty("ok");
  });

  it("refuses a missing or wrong bearer, the cron secret included, with 401", async () => {
    for (const authorization of ["", "Bearer fictional-cron-secret-0123456789", secret]) {
      expect((await check(authorization)).status).toBe(401);
    }
  });
});

describe("healthReadsModel.replicationSlot", () => {
  it("reads no slot on a database PowerSync doesn't replicate", async () => {
    expect(must(await healthReadsModel.replicationSlot())).toEqual({
      exists: false,
      active: false,
      lagBytes: 0,
    });
  });
});
