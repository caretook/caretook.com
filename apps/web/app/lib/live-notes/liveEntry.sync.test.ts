import type { SyncDb } from "../sync/index";

import { describe, expect, test } from "vitest";
import { oneSaveAtATime } from "./liveEntry.sync";

const db = () => ({}) as SyncDb;
const ENTRY = { groupId: "g1", id: "e1" };
const held = () => {
  let release = (_: boolean) => {};
  let fail = (_: Error) => {};
  const ended = new Promise<boolean>((resolve, reject) => ([release, fail] = [resolve, reject]));
  return { save: () => ended, release, fail };
};
/** Whether a save of `entry` in `copy` starts while the first one runs. */
const starts = async (copy: SyncDb, entry: typeof ENTRY, first: SyncDb) => {
  const one = held();
  const running = oneSaveAtATime(first, ENTRY, one.save);
  let began = false;
  const second = oneSaveAtATime(copy, entry, () => Promise.resolve((began = true)));
  await Promise.resolve();
  const early = began;
  one.release(true);
  await Promise.all([running, second]);
  expect(began).toBe(true);
  return early;
};

describe("oneSaveAtATime", () => {
  test("a second save of the same entry waits for the first", async () => {
    const copy = db();
    expect(await starts(copy, ENTRY, copy)).toBe(false);
  });

  test("another person's copy, another group's or another entry never waits", async () => {
    const copy = db();
    expect(await starts(db(), ENTRY, copy)).toBe(true);
    expect(await starts(copy, { ...ENTRY, groupId: "g2" }, copy)).toBe(true);
    expect(await starts(copy, { ...ENTRY, id: "e2" }, copy)).toBe(true);
  });

  test("one that fails lets the next run; each has its own outcome", async () => {
    const copy = db();
    const one = held();
    const first = oneSaveAtATime(copy, ENTRY, one.save);
    const second = oneSaveAtATime(copy, ENTRY, () => Promise.resolve("saved"));
    one.fail(new Error("refused"));
    await expect(first).rejects.toThrow("refused");
    expect(await second).toBe("saved");
    expect(await oneSaveAtATime(copy, ENTRY, () => Promise.resolve("again"))).toBe("again");
  });
});
