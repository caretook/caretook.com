import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIRST_SYNC_RECONNECT_AFTER_MS,
  FIRST_SYNC_RELOAD_AFTER_MS,
  FIRST_SYNC_RELOAD_GUARD_MS,
  followReconnects,
  RECONNECT_HUNG_AFTER_MS,
  recoverFirstSync,
  retryFirstSync,
} from "./firstSyncRecovery";

// A first sync that stops before it's done (B-2845): reconnected, then the
// page reloaded once, and Try again.

const actions = ({ connected = true, hung = false, mayReload = true } = {}) => ({
  connected: () => connected,
  hung: () => hung,
  downloaded: vi.fn((): number | null => 980),
  reconnect: vi.fn(),
  mayReload: vi.fn(() => mayReload),
  reloadIn: (): number | null => null,
  reload: vi.fn(),
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("recoverFirstSync", () => {
  it("reconnects first, then reloads the page", () => {
    const a = actions();
    recoverFirstSync(a);
    vi.advanceTimersByTime(FIRST_SYNC_RECONNECT_AFTER_MS - 1);
    expect(a.reconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(a.reconnect).toHaveBeenCalledTimes(1);
    expect(a.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS - FIRST_SYNC_RECONNECT_AFTER_MS);
    expect(a.reload).toHaveBeenCalledTimes(1);
  });

  it("keeps reconnecting when the guard refuses a reload, or with no connection (which takes no turn of the guard)", () => {
    const refused = actions({ mayReload: false });
    const offline = actions({ connected: false });
    recoverFirstSync(refused);
    recoverFirstSync(offline);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS * 10);
    for (const a of [refused, offline]) {
      expect(a.reload).not.toHaveBeenCalled();
      expect(a.reconnect.mock.calls.length).toBeGreaterThan(2);
    }
    expect(offline.mayReload).not.toHaveBeenCalled();
  });

  it.each([
    ["can't be read", null],
    ["takes no writes, so none of the guard is left", 0],
  ])("waits longer each time, never past the reload guard, where storage %s", (_, reloadIn) => {
    const a = { ...actions({ mayReload: false }), reloadIn: () => reloadIn };
    const at: number[] = [];
    a.reconnect.mockImplementation(() => void at.push(Date.now()));
    recoverFirstSync(a);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_GUARD_MS * 8);
    const waits = at.slice(1).map((time, i) => time - at[i]!);
    expect(waits.slice(2, 4)).toEqual([waits[1]! * 2, waits[1]! * 4]);
    expect(Math.max(...waits)).toBe(FIRST_SYNC_RELOAD_GUARD_MS);
  });

  it("reloads once the guard allows it again", () => {
    const a = actions();
    a.mayReload.mockReturnValueOnce(false);
    recoverFirstSync(a);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS);
    expect(a.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS);
    expect(a.reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["connected", {}],
    ["with a reconnect that never ends", { connected: false, hung: true }],
  ])("%s, a page the guard reloaded reloads again as soon as the guard allows it", (_, state) => {
    const opened = Date.now();
    const left = () => Math.max(0, FIRST_SYNC_RELOAD_GUARD_MS - (Date.now() - opened));
    const a = { ...actions(state), mayReload: () => left() === 0, reloadIn: left };
    recoverFirstSync(a);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_GUARD_MS - 1);
    expect(a.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(a.reload).toHaveBeenCalledTimes(1);
  });

  it("starts no reconnect just before the guard ends: under way, it would put the reload off", () => {
    const allowedAt = Date.now() + FIRST_SYNC_RELOAD_AFTER_MS + 2_000;
    let connected = true;
    const a = {
      ...actions(),
      connected: () => connected,
      mayReload: () => Date.now() >= allowedAt,
      reloadIn: () => allowedAt - Date.now(),
    };
    recoverFirstSync(a);
    vi.advanceTimersByTime(FIRST_SYNC_RECONNECT_AFTER_MS);
    a.reconnect.mockImplementation(() => void (connected = false));
    vi.advanceTimersByTime(allowedAt - Date.now());
    expect(a.reload).toHaveBeenCalledTimes(1);
  });

  it("reloads when the reconnect never ends, though PowerSync says it isn't connected", () => {
    const a = actions({ connected: false, hung: true });
    recoverFirstSync(a);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS);
    expect(a.reload).toHaveBeenCalledTimes(1);
  });

  it("leaves a download that moves again alone, and steps in once it stands still", () => {
    const a = actions({ mayReload: false });
    a.downloaded.mockReturnValueOnce(100).mockReturnValueOnce(400);
    recoverFirstSync(a);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS * 2);
    expect(a.reconnect).toHaveBeenCalledTimes(2);
    a.downloaded.mockReturnValue(400);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS);
    expect(a.reconnect).toHaveBeenCalledTimes(3);
  });

  it("does nothing once stopped, at any step", () => {
    const late = actions({ mayReload: false });
    const stop = recoverFirstSync(late);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS);
    stop();
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS * 3);
    expect(late.reconnect).toHaveBeenCalledTimes(2);
    const a = actions();
    recoverFirstSync(a)();
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS);
    expect(a.reconnect).not.toHaveBeenCalled();
    expect(a.reload).not.toHaveBeenCalled();
  });
});

describe("retryFirstSync", () => {
  it("reloads, guard or not; with no connection it only reconnects", () => {
    const a = actions({ mayReload: false });
    retryFirstSync(a);
    expect(a.reload).toHaveBeenCalledTimes(1);
    const offline = actions({ connected: false });
    retryFirstSync(offline);
    expect(offline.reload).not.toHaveBeenCalled();
    expect(offline.reconnect).toHaveBeenCalledTimes(1);
  });

  it("reloads when a reconnect never ended: another would wait behind it", () => {
    const a = actions({ connected: false, hung: true });
    retryFirstSync(a);
    expect(a.reload).toHaveBeenCalledTimes(1);
    expect(a.reconnect).not.toHaveBeenCalled();
  });
});

describe("followReconnects", () => {
  it("calls one hung once it has taken too long, a later one waiting behind it included", async () => {
    const reconnects = followReconnects();
    expect(reconnects.hung()).toBe(false);
    let end = () => undefined as void;
    reconnects.follow(new Promise<void>((resolve) => (end = resolve)));
    vi.advanceTimersByTime(RECONNECT_HUNG_AFTER_MS - 1);
    expect(reconnects.hung()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(reconnects.hung()).toBe(true);
    // The next one's failure doesn't hide the first.
    reconnects.follow(Promise.reject(new Error("refused")));
    await vi.advanceTimersByTimeAsync(0);
    expect(reconnects.hung()).toBe(true);
    end();
    await vi.advanceTimersByTimeAsync(0);
    expect(reconnects.hung()).toBe(false);
    expect(reconnects.since()).toBeNull();
  });

  it("counts from the newer one's start once the older has ended", async () => {
    const reconnects = followReconnects();
    let end = () => undefined as void;
    reconnects.follow(new Promise<void>((resolve) => (end = resolve)));
    vi.advanceTimersByTime(RECONNECT_HUNG_AFTER_MS);
    const newer = Date.now();
    reconnects.follow(new Promise(() => undefined));
    end();
    await vi.advanceTimersByTimeAsync(0);
    expect(reconnects.since()).toBe(newer);
    expect(reconnects.hung()).toBe(false);
  });
});
