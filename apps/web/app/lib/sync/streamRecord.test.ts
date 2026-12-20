import { afterEach, describe, expect, it, vi } from "vitest";

import { recordStream, streamFigures } from "./streamRecord";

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

afterEach(() => void vi.useRealTimers());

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

  it("dates a read that waits, and none while the reader is busy with a piece", async () => {
    let feed: (piece: Uint8Array) => void = () => undefined;
    const { page } = recordedPage(
      new Response(
        new ReadableStream<Uint8Array>({ start: (stream) => void (feed = (piece) => stream.enqueue(piece)) }),
      ),
    );
    const reader = await readerOf(page);
    expect(streamFigures(page).readingSince).toBeNull();
    vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00Z"), toFake: ["Date"] });
    const piece = reader.read();
    expect(streamFigures(page).readingSince).toBe(Date.parse("2027-01-01T12:00:00Z"));
    feed(new Uint8Array([1]));
    await piece;
    expect(streamFigures(page).readingSince).toBeNull();
    // The end of the stream, and of a cancelled one, leaves nothing waiting.
    const last = reader.read();
    await reader.cancel();
    await last;
    expect(streamFigures(page).readingSince).toBeNull();
  });
});
