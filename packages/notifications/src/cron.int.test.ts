import { isError, jobRunModel, newError } from "@caretook/data";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleOutboxCron } from "./cron";
import { createMemorySender } from "./senders";

const secret = "outbox-cron-secret";
const request = () =>
  new Request("http://localhost/api/cron/outbox", { headers: { authorization: `Bearer ${secret}` } });
const counts = { claimed: 0, sent: 0, failed: 0 };
const sweepOk = (() => Promise.resolve(counts)) as never;

afterEach(() => vi.restoreAllMocks());

const outboxRun = async () => {
  const rows = await jobRunModel.list();
  if (isError(rows)) throw rows;
  return rows.find((row) => row.name === "outbox");
};

describe("handleOutboxCron records its run", () => {
  it("records outbox as ok when the sweep succeeds", async () => {
    // Another file on this worker may already have recorded outbox as ok:
    // seed an old success, then the run must move it later.
    const seeded = await jobRunModel.record("outbox", { ok: true, now: new Date("2020-01-01T00:00:00Z") });
    if (isError(seeded)) throw seeded;
    const before = await outboxRun();
    const res = await handleOutboxCron(request(), { secret, sender: createMemorySender(), sweep: sweepOk });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(counts);
    const row = await outboxRun();
    expect(row?.lastOkAt).toBeTruthy();
    expect(row?.lastOkAt).not.toEqual(before?.lastOkAt);
    expect(Date.parse(row?.lastOkAt ?? "")).toBeGreaterThan(Date.parse(before?.lastOkAt ?? ""));
    expect(row?.failedSteps).toBe("");
  });

  it("records a failure and still answers 500 when the sweep returns an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const before = await outboxRun();
    const sweep = (() => Promise.resolve(newError({ code: "notify:send" }))) as never;
    const res = await handleOutboxCron(request(), { secret, sweep });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Sweep failed" });
    const row = await outboxRun();
    expect(row?.lastFailedAt).toBeTruthy();
    expect(row?.lastFailedAt).not.toEqual(before?.lastFailedAt);
  });

  it("answers as before when recording throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const record = () => {
      throw new Error("database down");
    };
    const ok = await handleOutboxCron(request(), { secret, sweep: sweepOk, record });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual(counts);
    const failing = (() => Promise.resolve(newError({ code: "notify:send" }))) as never;
    expect((await handleOutboxCron(request(), { secret, sweep: failing, record })).status).toBe(500);
  });
});
