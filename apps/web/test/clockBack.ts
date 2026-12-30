import { onTestFinished, vi } from "vitest";

/**
 * The clock goes back two hours as the page's next `type` event of this test starts, before the app hears it: what
 * a card shows is then ahead of the clock, which the write refuses. Moved any earlier, a device read that comes in
 * between reads the line again at the new time, and the write takes it.
 */
export const clockBackOnNext = (type: "submit" | "click") => {
  const back = () => vi.setSystemTime(Date.now() - 2 * 3_600_000);
  window.addEventListener(type, back, { capture: true, once: true });
  onTestFinished(() => window.removeEventListener(type, back, true));
};
