import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nativePlatform } from "../native/platform";
import {
  closeQuickEntry,
  holdQuickEntryField,
  offerQuickEntry,
  onWarmQuickEntry,
  openQuickEntry,
  quickEntryIsOffered,
  quickEntryIsOpen,
  warmQuickEntry,
} from "./quickEntryOpen";

vi.mock("../native/platform", () => ({ nativePlatform: vi.fn(() => "web") }));

// No DOM here: the window only takes the listeners.
beforeEach(() => void vi.stubGlobal("window", new EventTarget()));
afterEach(() => {
  closeQuickEntry();
  vi.unstubAllGlobals();
});

describe("quick entry's open state", () => {
  it("opens and closes", () => {
    expect(quickEntryIsOpen()).toBe(false);
    openQuickEntry();
    expect(quickEntryIsOpen()).toBe(true);
    openQuickEntry();
    expect(quickEntryIsOpen()).toBe(true);
    closeQuickEntry();
    expect(quickEntryIsOpen()).toBe(false);
  });

  it("holds the frame's offer until it's withdrawn", () => {
    const withdraw = offerQuickEntry(true);
    expect(quickEntryIsOffered()).toBe(true);
    withdraw();
    expect(quickEntryIsOffered()).toBe(false);
    offerQuickEntry(false)();
    expect(quickEntryIsOffered()).toBe(false);
  });

  it("passes a warm-up to whoever listens, until they stop", () => {
    let heard = 0;
    const stop = onWarmQuickEntry(() => (heard += 1));
    warmQuickEntry();
    expect(heard).toBe(1);
    stop();
    warmQuickEntry();
    expect(heard).toBe(1);
  });
});

describe("the field's focus as the sheet opens", () => {
  const FRAME = 16;
  /** A field that counts its focuses, with the clock and frames by hand (no DOM here). */
  const opening = () => {
    const focus = vi.fn();
    const letGo = holdQuickEntryField(() => ({ focus }) as unknown as HTMLElement);
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, FRAME));
    return { focus, letGo };
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.mocked(nativePlatform).mockReturnValue("web");
  });

  it("is in the tap itself on the web, where a later one brings no keyboard", () => {
    const { focus, letGo } = opening();
    openQuickEntry();
    expect(focus).toHaveBeenCalledOnce();
    letGo();
  });

  it("waits in the iPhone app until the sheet is drawn", () => {
    vi.mocked(nativePlatform).mockReturnValue("ios");
    const { focus, letGo } = opening();
    openQuickEntry();
    expect(quickEntryIsOpen()).toBe(true);
    vi.advanceTimersByTime(FRAME);
    expect(focus).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(focus).toHaveBeenCalledOnce();
    letGo();
  });

  it("in the iPhone app, is at once on a second tap, and none once it's closed", () => {
    vi.mocked(nativePlatform).mockReturnValue("ios");
    const { focus, letGo } = opening();
    openQuickEntry();
    openQuickEntry();
    expect(focus).toHaveBeenCalledOnce();
    closeQuickEntry();
    vi.runAllTimers();
    expect(focus).toHaveBeenCalledOnce();
    letGo();
  });
});
