import type { DisplayKind } from "@caretook/data/domain";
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

const { displayQueue, displaysAside, holdDisplays, setDisplaysAside } = await import("./displayQueue");
const { forgetAdded } = await import("~/lib/auth/onForget");

const photo = () => new Blob(["made-up"], { type: "image/jpeg" });
/** A reader whose answers the test gives, one a call, in the order asked. */
const reader = () => {
  const asked: {
    known?: string;
    seen?: string | null;
    kinds?: readonly string[];
    answer(said: DisplayRead): void;
    fail(): void;
  }[] = [];
  const read = (
    _picture: Blob,
    options: { known?: string; seen?: string | null; kinds?: readonly string[] } = {},
  ) =>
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
const ALL = ["cuff", "oximeter", "thermometer", "scale"] as const;
const settled = () => new Promise((done) => setTimeout(done, 0));

describe("the photos of devices taken one after another", () => {
  it("takes each in at once, with its time, and puts each reading on its own photo as it comes", async () => {
    const { asked, read } = reader();
    let clock = 100;
    const queue = displayQueue({ read, now: () => clock, reads: () => ["cuff", "oximeter"] });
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
    const queue = displayQueue({ read, reads: () => ALL });
    queue.add(photo());
    queue.add(photo());
    asked[0]!.answer({ failed: true });
    asked[1]!.fail();
    await settled();
    expect(queue.items().map((one) => one.state === "missed" && one.why)).toEqual(["failed", "failed"]);
  });

  it("reads a photo again with the kind the person names, and renames a read one without asking", async () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read, reads: () => ALL });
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
    const queue = displayQueue({ read, reads: () => ALL });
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

  it("tells the reader the device the words round the screen named, and tells it nothing where none did", () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read, reads: () => ALL });
    queue.add(photo(), undefined, "cuff");
    queue.add(photo(), undefined, null);
    expect(asked[0]).toMatchObject({ seen: "cuff" });
    expect(asked[0]).not.toHaveProperty("known");
    expect(asked[1]).not.toHaveProperty("seen");
  });

  it("asks the phone nothing where it reads no device: the kind told or picked is typed, and with none it is asked", () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read, reads: () => [] });
    queue.add(photo(), undefined, "cuff");
    const untold = queue.add(photo());
    expect(queue.items()[0]).toMatchObject({ state: "missed", why: "typed", kind: "cuff" });
    expect(queue.items()[1]).toMatchObject({ state: "missed", why: "kind" });
    expect(queue.items()[1]).not.toHaveProperty("kind");
    expect(queue.reading()).toBe(false);
    queue.as(untold, "scale");
    expect(queue.items()[1]).toMatchObject({ state: "missed", why: "typed", kind: "scale" });
    expect(asked).toHaveLength(0);
  });

  it("reads only the kinds the phone reads, as it says when each photo comes", async () => {
    const { asked, read } = reader();
    let reads: readonly DisplayKind[] = [];
    const queue = displayQueue({ read, reads: () => reads });
    queue.add(photo(), "cuff");
    expect(asked).toHaveLength(0);
    // The phone's model turned up after the first photo.
    reads = ["cuff"];
    queue.add(photo(), "thermometer");
    expect(asked).toHaveLength(0);
    const cuff = queue.add(photo(), "cuff");
    expect(asked).toHaveLength(1);
    asked[0]!.answer(READ);
    await settled();
    queue.as(cuff, "scale");
    expect(queue.items()[2]).toMatchObject({ state: "missed", why: "typed", kind: "scale" });
    expect(queue.items()[2]).not.toHaveProperty("named");
    expect(asked).toHaveLength(1);
    // Back to the kind it reads: read anew, with the kind told.
    queue.as(cuff, "cuff");
    expect(asked[1]).toMatchObject({ known: "cuff" });
  });

  it("lets a photo go when it is removed, and all of them when cleared: a late answer finds nothing", async () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read, reads: () => ALL });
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

  it("lets a saved photo's picture go at once and keeps its place and its reading", async () => {
    const { asked, read } = reader();
    const queue = displayQueue({ read, reads: () => ALL });
    const saved = queue.add(photo());
    const waits = queue.add(photo());
    asked[0]!.answer(READ);
    await settled();
    queue.spend([saved]);
    const [first, second] = queue.items();
    expect([first?.id, first?.state, first?.picture.size]).toEqual([saved, "read", 0]);
    expect([second?.id, second?.picture.size]).toEqual([waits, photo().size]);
  });

  it("is emptied where a place holds it when the person's data is forgotten, so nothing is set aside after", () => {
    const { read } = reader();
    const queue = displayQueue({ read, reads: () => ALL });
    const release = holdDisplays(queue);
    queue.add(photo());
    forgetAdded();
    expect(queue.items()).toEqual([]);
    // The place closes after the sign-out: with nothing left, what it would set aside holds no photo.
    release();
    setDisplaysAside("a group, a person", { queue, urls: new Map(), left: null });
    expect(displaysAside("a group, a person")?.queue.items()).toEqual([]);
    forgetAdded();
    expect(displaysAside("a group, a person")).toBeUndefined();
  });
});
