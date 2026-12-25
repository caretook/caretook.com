import { describe, expect, it } from "vitest";
import {
  type DisplayModelPlugin,
  type OneRead,
  progressLine,
  readAll,
  type ReadHooks,
  SECONDS_A_PHOTO,
} from "./displayModelRead";

const fine: OneRead = { answers: 12, failures: 0, broken: 0, unwritten: false, seconds: 30 };

function standIn(waiting: string[], photos: number, answer: (id: string, time: number) => OneRead) {
  const calls: string[] = [];
  const asked: Record<string, number> = {};
  const plugin: DisplayModelPlugin = {
    awake: ({ on }) => Promise.resolve(void calls.push(on ? "on" : "off")),
    waiting: () => Promise.resolve({ photos, waiting }),
    readOne: ({ id }) => {
      calls.push(id);
      asked[id] = (asked[id] ?? 0) + 1;
      return Promise.resolve(answer(id, asked[id]));
    },
  };
  return { plugin, calls };
}

function hooks(over: Partial<ReadHooks> = {}): ReadHooks & { lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    say: (line) => void lines.push(line),
    inFront: () => Promise.resolve(),
    wasAway: () => false,
    left: () => false,
    ...over,
  };
}

describe("the long read of the kept photos", () => {
  it("says where it is and how long is left", () => {
    expect(progressLine(9, 23, 250)).toBe("Picture 9 of 23, about 4 min left");
    expect(progressLine(23, 23, 20)).toBe("Picture 23 of 23, under a minute left");
  });

  it("reads only what still waits, counting on from what was answered, with the screen on until the end", async () => {
    const { plugin, calls } = standIn(["c", "d"], 4, () => fine);
    const told = hooks();
    const done = await readAll(plugin, "folder", 3, told);
    expect(calls).toEqual(["on", "c", "d", "off"]);
    expect(done).toMatchObject({ photos: 4, skipped: 2, read: 2, answers: 24, failures: 0, stopped: false });
    // The first by the time measured before, the next by this read's own.
    expect(told.lines).toEqual([
      progressLine(3, 4, SECONDS_A_PHOTO * 2),
      "Picture 4 of 4, under a minute left",
    ]);
  });

  it("lets the screen sleep after a failure too, and stops at a missing model", async () => {
    const { plugin, calls } = standIn(["a", "b"], 2, () => ({ failed: "unavailable" }));
    expect(await readAll(plugin, "folder", 3, hooks())).toEqual({ failed: "unavailable" });
    expect(calls).toEqual(["on", "a", "off"]);
    const thrown = standIn(["a"], 1, () => {
      throw new Error("gone");
    });
    await expect(readAll(thrown.plugin, "folder", 3, hooks())).rejects.toThrow();
    expect(thrown.calls).toEqual(["on", "a", "off"]);
  });

  it("goes past a photo whose picture won't open", async () => {
    const { plugin } = standIn(["a", "b"], 2, (id) => (id === "a" ? { failed: "photo" } : fine));
    expect(await readAll(plugin, "folder", 3, hooks())).toMatchObject({ read: 1, unread: 1 });
  });

  it("reads a photo once more when its answers broke off while the app was away, and only once", async () => {
    const broke: OneRead = { ...fine, answers: 9, failures: 3, broken: 3 };
    let away = true;
    const once = standIn(["a", "b"], 2, (_, time) => (time === 1 ? broke : fine));
    const done = await readAll(once.plugin, "folder", 3, hooks({ wasAway: () => away }));
    expect(once.calls).toEqual(["on", "a", "a", "b", "b", "off"]);
    expect(done).toMatchObject({ read: 2, failures: 0 });
    const always = standIn(["a"], 1, () => broke);
    expect(await readAll(always.plugin, "folder", 3, hooks({ wasAway: () => away }))).toMatchObject({
      read: 1,
      failures: 3,
    });
    expect(always.calls).toEqual(["on", "a", "a", "off"]);
    // Broken with the app in front the whole time: the next read takes it, not this one.
    away = false;
    const front = standIn(["a"], 1, () => broke);
    await readAll(front.plugin, "folder", 3, hooks({ wasAway: () => away }));
    expect(front.calls).toEqual(["on", "a", "off"]);
  });

  it("waits until the app is in front, and stops when the page was left", async () => {
    let front = () => {};
    const waited = new Promise<void>((resolve) => (front = resolve));
    const { plugin, calls } = standIn(["a"], 1, () => fine);
    const reading = readAll(plugin, "folder", 3, hooks({ inFront: () => waited }));
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(["on"]);
    front();
    await reading;
    expect(calls).toEqual(["on", "a", "off"]);

    let read = 0;
    const leaving = standIn(["a", "b", "c"], 3, () => {
      read += 1;
      return fine;
    });
    const done = await readAll(leaving.plugin, "folder", 3, hooks({ left: () => read > 0 }));
    expect(done).toMatchObject({ read: 1, stopped: true });
    expect(leaving.calls).toEqual(["on", "a", "off"]);
  });
});
