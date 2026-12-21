import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => closeQuickEntry());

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
  /** A field that counts its focuses, and the browser's frames by hand (no DOM here). */
  const opening = () => {
    const focus = vi.fn();
    const letGo = holdQuickEntryField(() => ({ focus }) as unknown as HTMLElement);
    const frames: (() => void)[] = [];
    vi.stubGlobal("requestAnimationFrame", (fn: () => void) => frames.push(fn));
    vi.useFakeTimers();
    return { focus, letGo, frame: () => frames.splice(0).forEach((fn) => fn()) };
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
    const { focus, letGo, frame } = opening();
    openQuickEntry();
    expect(quickEntryIsOpen()).toBe(true);
    frame();
    expect(focus).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(focus).toHaveBeenCalledOnce();
    letGo();
  });

  it("in the iPhone app, is at once on a second tap, and none once it's closed", () => {
    vi.mocked(nativePlatform).mockReturnValue("ios");
    const { focus, letGo, frame } = opening();
    openQuickEntry();
    openQuickEntry();
    expect(focus).toHaveBeenCalledOnce();
    closeQuickEntry();
    frame();
    vi.runAllTimers();
    expect(focus).toHaveBeenCalledOnce();
    letGo();
  });
});
