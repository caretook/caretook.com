import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FELT_GAP_MS, feltBy, feltSave, feltTick } from "./savedTap";

const kinds: string[] = [];
/** What was asked since the last look. */
const asked = () => kinds.splice(0);

beforeEach(() => {
  vi.useFakeTimers();
  feltBy((kind) => kinds.push(kind ?? "plain"));
});
afterEach(() => {
  // Past the gap: no test's last save is the next one's.
  vi.advanceTimersByTime(FELT_GAP_MS);
  feltBy(() => undefined);
  asked();
});

it("one save passing two points buzzes once; past the gap the other point is a new save", () => {
  feltSave("edit");
  vi.advanceTimersByTime(FELT_GAP_MS - 1);
  feltSave("guard");
  expect(asked()).toEqual(["plain"]);
  vi.advanceTimersByTime(1);
  feltSave("guard");
  expect(asked()).toEqual(["plain"]);
});

it("a point whose save began before the last buzz is that same save, however late its answer", () => {
  const began = Date.now();
  feltSave("edit");
  vi.advanceTimersByTime(5 * FELT_GAP_MS);
  feltSave("guard", began);
  expect(asked()).toEqual(["plain"]);
  feltSave("guard", Date.now());
  expect(asked()).toEqual(["plain"]);
});

it("the same point again is a new save, however soon", () => {
  feltSave("dose");
  feltSave("dose");
  expect(asked()).toEqual(["plain", "plain"]);
});

it("a tick is light, drops nothing and is never dropped", () => {
  feltSave("form");
  feltTick();
  feltTick();
  feltSave("form");
  expect(asked()).toEqual(["plain", "light", "light", "plain"]);
});
