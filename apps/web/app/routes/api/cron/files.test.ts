import type * as Data from "~/.server/data";
import type * as Notifications from "~/.server/notifications";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newError } from "@caretook/data/errors";

import { action, loader } from "./files";

// The purge itself is stubbed: its rules have their own integration tests.
const purge = vi.hoisted(() => vi.fn());
vi.mock("~/.server/data", async (importOriginal) => {
  const real = await importOriginal<typeof Data>();
  return { ...real, documentPurgeService: { purge } };
});

// The run record is stubbed too, so this unit test never writes to a database.
const record = vi.hoisted(() => vi.fn());
vi.mock("~/.server/notifications", async (importOriginal) => {
  const real = await importOriginal<typeof Notifications>();
  return {
    ...real,
    runCronJob: (name: Notifications.JobName, work: () => unknown) => real.runCronJob(name, work, { record }),
  };
});

const SECRET = "fictional-cron-secret-0123456789";
const COUNTS = { removed: 2, entryDeleted: 1, unconfirmed: 3, groupDeleted: 4, objectsFailed: 0 };

const call = (authorization?: string, method = "GET") => {
  const request = new Request("http://localhost/api/cron/files", {
    method,
    headers: authorization ? { authorization } : {},
  });
  return method === "GET" ? loader({ request } as never) : action({ request } as never);
};

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  purge.mockResolvedValue(COUNTS);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("/api/cron/files", () => {
  it("refuses every call with 503 when no secret is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
    expect(purge).not.toHaveBeenCalled();
  });

  it("refuses a missing or wrong bearer with 401", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer not-the-secret")).status).toBe(401);
    expect((await call(SECRET)).status).toBe(401);
    expect(purge).not.toHaveBeenCalled();
  });

  it("runs the purge on the right bearer and answers its counts", async () => {
    for (const method of ["GET", "POST"]) {
      const res = await call(`Bearer ${SECRET}`, method);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(COUNTS);
    }
    expect(purge).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalledWith("files", expect.objectContaining({ ok: true }));
  });

  it("answers 500 when the purge fails", async () => {
    purge.mockResolvedValue(newError({ code: "recipientDocumentModel:remove" }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    expect(record).toHaveBeenCalledWith("files", expect.objectContaining({ ok: false }));
  });

  it("answers as before when recording throws", async () => {
    record.mockImplementation(() => {
      throw new Error("database down");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(COUNTS);
  });
});
