import { vi } from "vitest";

/**
 * The clock goes back two hours as the page's next `type` event starts, before the app hears it: what a card
 * shows is then ahead of the clock, which the write refuses. Moved any earlier, a device read that comes in
 * between reads the line again at the new time, and the write takes it.
 */
export const clockBackOnNext = (type: "submit" | "click") =>
  window.addEventListener(type, () => vi.setSystemTime(Date.now() - 2 * 3_600_000), {
    capture: true,
    once: true,
  });
