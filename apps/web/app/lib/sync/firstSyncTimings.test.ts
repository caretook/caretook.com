import { describe, expect, it, vi } from "vitest";

import {
  recordStream,
  showsTimings,
  streamFigures,
  timingsLine,
  workerState,
  type TimingFacts,
} from "./firstSyncTimings";

const SYNC_URL = "https://sync.example.com/";
const STREAM_URL = "https://sync.example.com/sync/stream";

/** A page whose `fetch` answers with `response`, recorded. */
const recordedPage = (response: Response) => {
  const fetched = vi.fn<typeof fetch>(() => Promise.resolve(response));
  const page = { fetch: fetched as typeof fetch };
  recordStream(page, SYNC_URL);
  return { page, fetched };
};

const readerOf = async (page: { fetch: typeof fetch }) => {
  const { body } = await page.fetch(STREAM_URL, { method: "POST" });
  if (!body) throw new Error("no body");
  return body.getReader();
};

describe("showsTimings", () => {
  it("is for staging only", () => {
    expect(["staging", "production", "demo", "", undefined].filter(showsTimings)).toEqual(["staging"]);
  });
});

describe("recordStream", () => {
  it("hands on the same pieces in order, and notes how many, their size and the latest's time", async () => {
    const pieces = [new Uint8Array([1, 2, 3]), new Uint8Array([4]), new Uint8Array([5, 6])];
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        for (const piece of pieces) stream.enqueue(piece);
        stream.close();
      },
    });
    const response = new Response(body);
    const { page, fetched } = recordedPage(response);
    // A second open of the database: still noted once.
    recordStream(page, SYNC_URL);
    const before = performance.now();
    const init = { method: "POST" };
    expect(await page.fetch(STREAM_URL, init)).toBe(response);
    expect(fetched.mock.calls).toEqual([[STREAM_URL, init]]);
    expect(fetched.mock.calls[0]?.[1]).toBe(init);

    const reader = response.body!.getReader();
    const read: unknown[] = [];
    for (let next = await reader.read(); !next.done; next = await reader.read()) read.push(next.value);
    expect(read).toEqual(pieces);

    const figures = streamFigures(page);
    expect(figures).toMatchObject({ answered: true, pieces: 3, bytes: 6 });
    expect(figures.openedAt).toBeGreaterThanOrEqual(before);
    expect(figures.latestAt).toBeGreaterThanOrEqual(figures.openedAt ?? Infinity);
  });

  it("passes a cancel on to the stream", async () => {
    const cancel = vi.fn();
    const { page } = recordedPage(new Response(new ReadableStream({ cancel })));
    const reader = await readerOf(page);
    const pending = reader.read();
    await reader.cancel("left");
    expect(cancel).toHaveBeenCalledWith("left");
    expect((await pending).done).toBe(true);
    expect(streamFigures(page).pieces).toBe(0);
  });

  it("passes the stream's error, and a refused request's, on to the reader", async () => {
    const lost = new Error("connection lost");
    const { page, fetched } = recordedPage(
      new Response(new ReadableStream({ start: (stream) => stream.error(lost) })),
    );
    await expect((await readerOf(page)).read()).rejects.toBe(lost);
    fetched.mockRejectedValueOnce(lost);
    await expect(page.fetch(STREAM_URL)).rejects.toBe(lost);
    expect(streamFigures(page)).toMatchObject({ answered: false, pieces: 0 });
  });

  it("leaves every other request alone", async () => {
    const response = new Response("{}");
    const { page } = recordedPage(response);
    for (const url of ["https://sync.example.com/write-checkpoint2.json", "/sync/stream", "/rpc/me"])
      expect(await page.fetch(url)).toBe(response);
    expect(Object.hasOwn(response.body ?? {}, "getReader")).toBe(false);
    expect(streamFigures(page).openedAt).toBeNull();
  });
});

describe("timingsLine", () => {
  const facts: TimingFacts = {
    reload: false,
    stream: streamFigures({}),
    connected: null,
    database: { state: "closed" },
    worker: null,
  };

  it("says what isn't there: no stream seen, no database open", () => {
    const line = timingsLine(12_000, facts);
    expect(line).toContain("Stream: none seen");
    expect(line).toContain("Database: not open yet");
  });

  it("gives times as ages, and how long a question has gone unanswered", () => {
    const line = timingsLine(30_000, {
      ...facts,
      reload: true,
      connected: true,
      stream: { openedAt: 5_000, answered: true, latestAt: 18_000, pieces: 7, bytes: 2048 },
      database: { state: "asked", at: 10_500 },
    });
    for (const part of ["30.0 s", "reload", "12.0 s ago", "7 pieces", "2048 bytes", "25.0 s ago", "19.5 s"])
      expect(line).toContain(part);
  });

  it("gives an answer's time and count", () => {
    const line = timingsLine(12_000, { ...facts, database: { state: "answered", tookMs: 41.6, waiting: 3 } });
    expect(line).toContain("42 ms");
    expect(line).toContain("3 changes waiting");
  });

  it("names the service worker's state, one installing before the one it replaces", () => {
    const states = [undefined, { active: {}, installing: {} }, { active: {}, waiting: {} }, { active: {} }];
    expect(states.map(workerState)).toEqual(["none", "installing", "waiting", "active"]);
    for (const worker of states.map(workerState))
      expect(timingsLine(12_000, { ...facts, worker })).toContain(`Service worker: ${worker}`);
  });

  it("tells a service worker that couldn't be read from one not known yet", () => {
    expect(timingsLine(12_000, { ...facts, worker: "failed" })).toContain("Service worker: couldn't be read");
    expect(timingsLine(12_000, facts)).toContain("Service worker: not known yet");
  });
});
