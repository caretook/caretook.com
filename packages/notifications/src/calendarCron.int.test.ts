import { isError, jobRunModel, newError } from "@caretook/data";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type CronStep, handleCalendarCron } from "./calendarCron";
import { runCronJob } from "./cron";

const secret = "calendar-cron-secret";
const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/calendar", { headers: authorization ? { authorization } : {} });

afterEach(() => vi.restoreAllMocks());

const calendarRun = async () => {
  const rows = await jobRunModel.list();
  if (isError(rows)) throw rows;
  return rows.find((row) => row.name === "calendar");
};

describe("/api/cron/calendar", () => {
  it("refuses a missing or wrong secret without running a step, and 503s when none is set", async () => {
    const run = vi.fn();
    const steps: CronStep[] = [{ name: "s", run }];
    expect((await handleCalendarCron(request(), { secret, steps })).status).toBe(401);
    expect((await handleCalendarCron(request("Bearer nope"), { secret, steps })).status).toBe(401);
    expect((await handleCalendarCron(request(secret), { secret, steps })).status).toBe(401);
    expect((await handleCalendarCron(request(`Bearer ${secret}`), { secret: "", steps })).status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });

  it("answers 200 and records a success when every step succeeds", async () => {
    await jobRunModel.record("calendar", { ok: false, failedSteps: ["earlier"] });
    const steps: CronStep[] = [
      { name: "first", run: () => 1 },
      { name: "second", run: () => 2 },
    ];
    const res = await handleCalendarCron(request(`Bearer ${secret}`), { secret, steps });
    expect(res.status).toBe(200);
    const row = await calendarRun();
    expect(row?.failedSteps).toBe("");
    expect(row?.lastOkAt).toBeTruthy();
  });

  it("answers 500 with every step's result when a step fails, a failing step doesn't stop the next, and records only the failed steps", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const steps: CronStep[] = [
      { name: "first", run: () => ({ ok: 1 }) },
      {
        name: "broken",
        run: () => {
          throw new Error("down");
        },
      },
      { name: "errored", run: () => newError({ code: "notify:send" }) },
      { name: "last", run: () => "fine" },
    ];
    const res = await handleCalendarCron(request(`Bearer ${secret}`), { secret, steps });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      steps: [
        { name: "first", ok: true, result: { ok: 1 } },
        { name: "broken", ok: false, error: "Error" },
        { name: "errored", ok: false, error: "notify:send" },
        { name: "last", ok: true, result: "fine" },
      ],
    });
    const row = await calendarRun();
    expect(row?.failedSteps).toBe("broken,errored");
    expect(row?.lastFailedAt).toBeTruthy();
  });

  it("answers the same when recording the run fails, and logs the failure once", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const record = () => {
      throw new Error("database down");
    };
    const steps: CronStep[] = [{ name: "only", run: () => "fine" }];
    const res = await handleCalendarCron(request(`Bearer ${secret}`), { secret, steps, record });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ steps: [{ name: "only", ok: true, result: "fine" }] });
    expect(errors).toHaveBeenCalledTimes(1);
    expect(String(errors.mock.calls[0]?.[0])).toContain("cron: run record failed");
  });

  it("runs the reminders first, then the dose pings, Google push, pull and cleanup, staff notifications, and the series top-up last by default", async () => {
    // A clock before every fixture's dates. The steps read the whole worker
    // database, which keeps earlier files' rows: on the real clock the top-up
    // extends every series a fixed-clock file left behind (more of them each
    // day), work that ran past the test's timeout in a loaded full check.
    // Here no row is due, so each step runs its reads and writes nothing.
    const now = new Date("1990-01-01T18:00:00.000Z");
    const res = await handleCalendarCron(request(`Bearer ${secret}`), { secret, now });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { steps: { name: string; ok: boolean }[] };
    expect(body.steps.map((s) => s.name)).toEqual([
      "reminders",
      "dosePush",
      "googlePush",
      "googlePull",
      "googleCleanup",
      "staffPush",
      "seriesTopUp",
    ]);
    expect(body.steps[0]).toMatchObject({ name: "reminders", ok: true });
    expect(body.steps.at(-1)).toMatchObject({ name: "seriesTopUp", ok: true });
  });
});

describe("runCronJob", () => {
  it("records an error value or a throw as a failure, and rethrows the throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const record = vi.fn();
    const failure = newError({ code: "notify:send" });
    expect(await runCronJob("outbox", () => failure, { record })).toBe(failure);
    await expect(
      runCronJob(
        "outbox",
        () => {
          throw new Error("down");
        },
        { record },
      ),
    ).rejects.toThrow("down");
    expect(record.mock.calls.map(([, run]) => (run as { ok: boolean }).ok)).toEqual([false, false]);
  });
});
