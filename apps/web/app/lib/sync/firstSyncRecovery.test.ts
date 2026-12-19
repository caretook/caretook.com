import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIRST_SYNC_RECONNECT_AFTER_MS,
  FIRST_SYNC_RELOAD_AFTER_MS,
  recoverFirstSync,
  retryFirstSync,
} from "./firstSyncRecovery";

// A first sync that stops before it's done (B-2845): reconnected, then the
// page reloaded once, and Try again.

const actions = ({ connected = true, mayReload = true } = {}) => ({
  connected: () => connected,
  reconnect: vi.fn(),
  mayReload: vi.fn(() => mayReload),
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

  it("only reconnects again when the guard refuses a reload, or with no connection (which takes no turn of the guard)", () => {
    const refused = actions({ mayReload: false });
    const offline = actions({ connected: false });
    recoverFirstSync(refused);
    recoverFirstSync(offline);
    vi.advanceTimersByTime(FIRST_SYNC_RELOAD_AFTER_MS * 10);
    for (const a of [refused, offline]) {
      expect(a.reload).not.toHaveBeenCalled();
      expect(a.reconnect).toHaveBeenCalledTimes(2);
    }
    expect(offline.mayReload).not.toHaveBeenCalled();
  });

  it("does nothing once stopped", () => {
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
});
