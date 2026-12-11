import { afterEach, describe, expect, test, vi } from "vitest";
import { downloadQueue, type DownloadQueue } from "./downloadQueue";

// The newest job under a key wins, and a failed job waits for the next run.

const queues: DownloadQueue[] = [];
const newQueue = () => {
  const queue = downloadQueue("Test queue");
  queues.push(queue);
  return queue;
};

afterEach(() => {
  queues.splice(0).forEach((queue) => queue.stop());
  vi.restoreAllMocks();
});

describe("downloadQueue", () => {
  test("two adds under one key before it runs: only the second job runs", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const queue = newQueue();
    const ran: string[] = [];
    queue.add("doc-1", () => Promise.resolve(void ran.push("first")));
    queue.add("doc-1", () => Promise.resolve(void ran.push("second")));
    expect(queue.keys()).toEqual(["doc-1"]);

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    queue.run();
    await queue.idle();
    expect(ran).toEqual(["second"]);
    expect(queue.keys()).toEqual([]);
  });

  test("an add while its key runs queues the new job to run once after it", async () => {
    const queue = newQueue();
    const ran: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    queue.add("doc-1", async () => {
      ran.push("first:start");
      await gate;
      ran.push("first:end");
    });
    await vi.waitFor(() => expect(ran).toEqual(["first:start"]));

    queue.add("doc-1", () => Promise.resolve(void ran.push("second")));
    release();
    await queue.idle();
    expect(ran).toEqual(["first:start", "first:end", "second"]);
    expect(queue.keys()).toEqual([]);
  });

  test("a failed job stays queued and runs again when the device goes online", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const queue = newQueue();
    let calls = 0;
    queue.add("doc-1", () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error("network")) : Promise.resolve();
    });
    await queue.idle();
    expect(calls).toBe(1);
    expect(queue.keys()).toEqual(["doc-1"]);

    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(calls).toBe(2));
    await queue.idle();
    expect(queue.keys()).toEqual([]);
  });
});
