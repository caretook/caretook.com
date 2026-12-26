import type { DisplayRead } from "./displayRead";

import { describe, expect, it, vi } from "vitest";

vi.mock("./displayRead", () => ({
  readDisplay: vi.fn(),
  // Named again from the same answers: the kind told, nothing asked.
  namedAs: (read: { answers: (string | null)[] }, kind: string) => ({
    kind,
    answers: read.answers,
    named: { values: { [kind === "oximeter" ? "spo2" : "systolic"]: 98 }, look: [] },
  }),
}));

const { displayQueue } = await import("./displayQueue");

const photo = () => new Blob(["made-up"], { type: "image/jpeg" });
/** A reader whose answers the test gives, one a call, in the order asked. */
const reader = () => {
  const asked: {
    known?: string;
    kinds?: readonly string[];
    answer(said: DisplayRead): void;
    fail(): void;
  }[] = [];
  const read = (_picture: Blob, options: { known?: string; kinds?: readonly string[] } = {}) =>
    new Promise<DisplayRead>((answer, fail) =>
      asked.push({ ...options, answer, fail: () => fail(new Error("x")) }),
    );
  return { asked, read };
};
const READ: DisplayRead = {
  kind: "cuff",
  answers: ["a", "a"],
  named: { values: { systolic: 120 }, look: [] },
};
const settled = () => new Promise((done) => setTimeout(done, 0));

describe("the photos of devices taken one after another", () => {
  it("takes each in at once, with its time, and puts each reading on its own photo as it comes", async () => {
    const { asked, read } = reader();
    let clock = 100;
    const queue = displayQueue({ read, now: () => clock, kinds: ["cuff", "oximeter"] });
    const seen = vi.fn();
    queue.subscribe(seen);
    const first = queue.add(photo());
    clock = 200;
    const second = queue.add(photo());
    expect(queue.items().map(({ id, takenAt, state }) => [id, takenAt, state])).toEqual([
      [first, 100, "reading"],
      [second, 200, "reading"],
    ]);
    expect(queue.reading()).toBe(true);
    expect(asked.map(({ kinds }) => kinds)).toEqual([
      ["cuff", "oximeter"],
      ["cuff", "oximeter"],
    ]);
    // The second answers first: it is the second photo's.
    asked[1]!.answer({ kind: null, answers: [] });
    await settled();
    expect(queue.items().map(({ state }) => state)).toEqual(["reading", "missed"]);
    asked[0]!.answer(READ);
    await settled();
    expect(queue.items()[0]).toMatchObject({
      state: "read",
      kind: "cuff",
      named: { values: { systolic: 120 } },
    });
    expect(queue.items()[1]).toMatchObject({ state: "missed", why: "kind" });
    expect(queue.reading()).toBe(false);
    expect(seen.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it("counts a read that failed, or threw, as not read", async () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read });
    queue.add(photo());
    queue.add(photo());
    asked[0]!.answer({ failed: true });
    asked[1]!.fail();
    await settled();
    expect(queue.items().map((one) => one.state === "missed" && one.why)).toEqual(["failed", "failed"]);
  });

  it("reads a photo again with the kind the person names, and renames a read one without asking", async () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read });
    const missed = queue.add(photo());
    const named = queue.add(photo());
    asked[0]!.answer({ kind: null, answers: [] });
    asked[1]!.answer(READ);
    await settled();
    queue.as(missed, "oximeter");
    expect(queue.items()[0]!.state).toBe("reading");
    expect(asked[2]!.known).toBe("oximeter");
    queue.as(named, "oximeter");
    expect(asked).toHaveLength(3);
    expect(queue.items()[1]).toMatchObject({
      state: "read",
      kind: "oximeter",
      named: { values: { spo2: 98 } },
    });
  });

  it("keeps the kind a photo was read as when no number came, and never reads it as that again", async () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read });
    const told = queue.add(photo(), "cuff");
    const untold = queue.add(photo());
    asked[0]!.answer({ failed: true });
    asked[1]!.answer({ kind: null, answers: [] });
    await settled();
    expect(queue.items()[0]).toMatchObject({ state: "missed", why: "failed", kind: "cuff" });
    queue.as(told, "cuff");
    expect(asked).toHaveLength(2);
    queue.as(untold, "oximeter");
    asked[2]!.fail();
    await settled();
    expect(queue.items()[1]).toMatchObject({ state: "missed", why: "failed", kind: "oximeter" });
  });

  it("lets a photo go when it is removed, and all of them when cleared: a late answer finds nothing", async () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read });
    const gone = queue.add(photo());
    queue.add(photo());
    queue.remove(gone);
    asked[0]!.answer(READ);
    await settled();
    expect(queue.items()).toHaveLength(1);
    queue.clear();
    asked[1]!.answer(READ);
    await settled();
    expect(queue.items()).toEqual([]);
  });
});
