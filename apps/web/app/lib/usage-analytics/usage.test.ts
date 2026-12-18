import type { UsageEvent } from "@caretook/data/domain";
import type { SendOutcome } from "./usage";

import { ORPCError } from "@orpc/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock("../core/rpc", () => ({ rpc: { usage: api } }));

const {
  createRecorder,
  forgetUsageQueue,
  sendUsage,
  usageQueueKey,
  USAGE_FLUSH_MS,
  USAGE_QUEUE_MAX,
  USAGE_RETRY_MAX_MS,
} = await import("./usage");
const { sessionChanged, sessionEpoch } = await import("../auth/sessionEpoch");
const { USAGE_BATCH_MAX } = await import("@caretook/data/domain");

const USER = "00000000-0000-4000-8000-0000000000aa";
const KEY = usageQueueKey(USER);
const GROUP = "00000000-0000-4000-8000-0000000000bb";

const fakeStorage = (failWrites = false) => {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failWrites) throw new DOMException("full", "QuotaExceededError");
      store.set(k, v);
    },
    removeItem: (k: string) => void store.delete(k),
  };
};

/** A sender answering each call with the next outcome (then "sent"), keeping every batch. */
const fakeSend = (...outcomes: SendOutcome[]) => {
  const batches: UsageEvent[][] = [];
  const send = vi.fn((events: UsageEvent[]) => {
    batches.push(events);
    return Promise.resolve(outcomes.shift() ?? "sent");
  });
  return { send, batches };
};

const recorder = (
  opts: {
    send?: ReturnType<typeof fakeSend>["send"];
    storage?: ReturnType<typeof fakeStorage>;
    enabled?: boolean;
  } = {},
) => {
  const storage = opts.storage ?? fakeStorage();
  const send = opts.send ?? fakeSend().send;
  const r = createRecorder({
    userId: USER,
    send,
    storage,
    now: () => new Date("2026-03-01T10:00:00.000Z"),
    enabled: () => opts.enabled ?? true,
    release: () => "dev",
  });
  return { r, storage, send };
};

const stored = (storage: ReturnType<typeof fakeStorage>) =>
  JSON.parse(storage.store.get(KEY) ?? "[]") as UsageEvent[];

const SCREENS = ["groups/timeline", "groups/todos", "settings"] as const;
const open = (n: number) => ({ screen: SCREENS[n % SCREENS.length]! });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** The sizes `n` queued events go out in. */
const batchSizes = (n: number) =>
  Array.from({ length: Math.ceil(n / USAGE_BATCH_MAX) }, (_, i) =>
    Math.min(USAGE_BATCH_MAX, n - i * USAGE_BATCH_MAX),
  );

describe("the recorder", () => {
  it("records nothing while disabled", () => {
    const { r, storage } = recorder({ enabled: false });
    r.track("page.opened", open(1));
    expect(r.size()).toBe(0);
    expect(storage.store.has(KEY)).toBe(false);
  });

  it("never queues an event outside the catalog", () => {
    const { r, storage } = recorder();
    r.track("page.opened", open(1), "not-a-uuid");
    r.track("page.opened", { screen: "groups/2" });
    r.track("page.opened", open(1), GROUP);
    expect(stored(storage)).toMatchObject([{ name: "page.opened", groupId: GROUP }]);
  });

  it("keeps the newest events past the cap", () => {
    const { r, storage } = recorder();
    for (let i = 0; i <= USAGE_QUEUE_MAX; i++) r.track("jot.command", { command: i === 0 ? "page" : "day" });
    const kept = stored(storage);
    expect(kept).toHaveLength(USAGE_QUEUE_MAX);
    expect(kept.every((event) => event.name === "jot.command" && event.fields.command === "day")).toBe(true);
  });

  it("sends in batches of at most USAGE_BATCH_MAX until the queue is empty", async () => {
    const { send, batches } = fakeSend();
    const { r, storage } = recorder({ send });
    const n = USAGE_BATCH_MAX * 2 + 20;
    for (let i = 0; i < n; i++) r.track("page.opened", open(i));
    await r.flush();
    expect(batches.map((b) => b.length)).toEqual(batchSizes(n));
    expect(new Set(batches.flat().map((e) => e.id)).size).toBe(n);
    expect(storage.store.has(KEY)).toBe(false);
  });

  it("keeps a batch to retry, then sends it with the same ids", async () => {
    const { send, batches } = fakeSend("retry");
    const { r } = recorder({ send });
    r.track("page.opened", open(1));
    r.track("page.opened", open(2));
    await r.flush();
    expect(r.size()).toBe(2);
    await r.flush();
    expect(batches).toHaveLength(2);
    expect(batches[1]!.map((e) => e.id)).toEqual(batches[0]!.map((e) => e.id));
    expect(r.size()).toBe(0);
  });

  it("waits longer after each retry in a row, up to a cap, until a send gets through", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let clock = Date.parse("2026-03-01T10:00:00.000Z");
    const sentAt: number[] = [];
    let answer: SendOutcome = "retry";
    const r = createRecorder({
      userId: USER,
      send: () => {
        sentAt.push(clock);
        return Promise.resolve(answer);
      },
      storage: fakeStorage(),
      now: () => new Date(clock),
      enabled: () => true,
      release: () => "dev",
    });
    r.track("page.opened", open(1));
    // The timer: a send each USAGE_FLUSH_MS when one is due.
    const tickFor = async (ms: number) => {
      for (const end = clock + ms; clock < end;) {
        clock += USAGE_FLUSH_MS;
        if (r.due()) await r.flush();
      }
    };
    await tickFor(30 * 60_000);
    const gaps = sentAt.slice(1).map((at, i) => at - sentAt[i]!);
    expect(gaps.slice(0, 4)).toEqual([1, 2, 4, 8].map((n) => n * USAGE_FLUSH_MS));
    expect(gaps.slice(4).every((gap) => gap === USAGE_RETRY_MAX_MS)).toBe(true);
    expect(r.size()).toBe(1);

    answer = "sent";
    await tickFor(USAGE_RETRY_MAX_MS);
    expect(r.size()).toBe(0);
    r.track("page.opened", open(2));
    const before = sentAt.length;
    await tickFor(USAGE_FLUSH_MS);
    expect(sentAt).toHaveLength(before + 1);
  });

  it("drops each refused batch with its own trace and goes on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { send, batches } = fakeSend("drop", "drop");
    const { r } = recorder({ send });
    const n = USAGE_BATCH_MAX + 10;
    for (let i = 0; i < n; i++) r.track("page.opened", open(i));
    await r.flush();
    expect(batches.map((b) => b.length)).toEqual(batchSizes(n));
    expect(r.size()).toBe(0);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("keeps an event tracked during a send", async () => {
    const answers: ((outcome: SendOutcome) => void)[] = [];
    const batches: UsageEvent[][] = [];
    const send = vi.fn(
      (events: UsageEvent[]) =>
        new Promise<SendOutcome>((resolve) => {
          batches.push(events);
          answers.push(resolve);
        }),
    );
    const { r } = recorder({ send });
    r.track("page.opened", open(1));
    const flushed = r.flush();
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    r.track("jot.command", { command: "day" });
    answers[0]!("sent");
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    expect(batches[1]!.map((e) => e.name)).toEqual(["jot.command"]);
    answers[1]!("retry");
    await flushed;
    expect(r.size()).toBe(1);
  });

  it("sends from memory when storage refuses writes", async () => {
    const { send, batches } = fakeSend();
    const { r } = recorder({ send, storage: fakeStorage(true) });
    r.track("page.opened", open(1));
    await r.flush();
    expect(batches.flat()).toHaveLength(1);
  });

  it("reads a malformed stored queue as empty, with a trace", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const storage = fakeStorage();
    storage.store.set(KEY, "{not json");
    const { r } = recorder({ storage });
    expect(r.size()).toBe(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(KEY), expect.any(SyntaxError));
    r.track("page.opened", open(1));
    expect(stored(storage)).toHaveLength(1);
  });

  it("keeps another tab's unsent events when writing the shared queue", async () => {
    const storage = fakeStorage();
    const first = recorder({ storage }).r;
    const second = recorder({ storage }).r;
    first.track("page.opened", open(1));
    second.track("jot.command", { command: "day" });
    // The first tab closes without a flush; a later one sends what both queued.
    const { send, batches } = fakeSend();
    await recorder({ send, storage }).r.flush();
    expect(batches.flat().map((e) => e.name)).toEqual(["page.opened", "jot.command"]);
  });

  it("forgets the queue and its key", () => {
    const { r, storage } = recorder();
    r.track("page.opened", open(1));
    r.forget();
    expect(r.size()).toBe(0);
    expect(storage.store.has(KEY)).toBe(false);
  });

  it("leaves a trace when storage refuses to forget the queue", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const storage = fakeStorage();
    storage.removeItem = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const { r } = recorder({ storage });
    r.forget();
    expect(r.size()).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("forgetUsageQueue", () => {
  it("leaves a trace when storage refuses to remove a queue", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("localStorage", {
      [KEY]: "[]",
      removeItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
    });
    forgetUsageQueue();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("sendUsage", () => {
  const event = (): UsageEvent => ({
    id: crypto.randomUUID(),
    name: "page.opened",
    at: "2026-03-01T10:00:00.000Z",
    release: "dev",
    fields: { screen: "groups/timeline" },
  });
  const outcome = (failure: unknown) => {
    api.record.mockRejectedValueOnce(failure);
    return sendUsage(USER)([event()]);
  };

  it("retries what may get through later and drops a refused batch", async () => {
    await expect(outcome(new TypeError("Failed to fetch"))).resolves.toBe("retry");
    await expect(outcome(new ORPCError("TOO_MANY_REQUESTS", { status: 429 }))).resolves.toBe("retry");
    await expect(outcome(new ORPCError("UNAUTHORIZED", { status: 401 }))).resolves.toBe("retry");
    await expect(outcome(new ORPCError("BAD_REQUEST", { status: 400 }))).resolves.toBe("drop");
  });

  it("logs no connection as info, not a warning (B-2775)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await expect(outcome(new TypeError("Failed to fetch"))).resolves.toBe("retry");
    expect(warn).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining("didn't reach the server"),
      expect.any(TypeError),
    );
  });

  it("answers retry to a send that goes unanswered, with a trace", async () => {
    vi.useFakeTimers();
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    api.record.mockReturnValueOnce(new Promise(() => undefined));
    const sent = sendUsage(USER)([event()]);
    await vi.runAllTimersAsync();
    await expect(sent).resolves.toBe("retry");
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("after a 401, asks again (and tells the session check again) only once someone signs in", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    // The client tells the session check on each 401 for a user (lib/core/rpc.ts).
    api.record.mockImplementation(() => {
      sessionChanged();
      return Promise.reject(new ORPCError("UNAUTHORIZED", { status: 401 }));
    });
    const send = sendUsage(USER);
    const epoch = sessionEpoch();
    for (let i = 0; i < 4; i++) await expect(send([event()])).resolves.toBe("retry");
    expect(sessionEpoch()).toBe(epoch + 1);

    sessionChanged();
    api.record.mockReset().mockResolvedValue({ stored: 1 });
    await expect(send([event()])).resolves.toBe("sent");
  });

  it("sends as the user and maps success to sent", async () => {
    api.record.mockResolvedValueOnce({ stored: 1 });
    await expect(sendUsage(USER)([event()])).resolves.toBe("sent");
    expect(api.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ events: [expect.objectContaining({ name: "page.opened" })] }),
      expect.objectContaining({ context: { forUser: USER } }),
    );
  });
});
