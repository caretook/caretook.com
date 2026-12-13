import { describe, expect, it } from "vitest";
import { inSetupWindow, SETUP_WINDOW_DAYS } from "./setupWindow";

describe("inSetupWindow", () => {
  const joined = "2027-06-01T12:00:00.000Z";
  const at = Date.parse(joined);
  const windowMs = SETUP_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  it("holds through the window's last instant and not after", () => {
    expect(inSetupWindow(joined, at)).toBe(true);
    expect(inSetupWindow(joined, at + windowMs)).toBe(true);
    expect(inSetupWindow(joined, at + windowMs + 1)).toBe(false);
  });

  it("holds when the device's clock is behind the join", () => {
    expect(inSetupWindow(joined, at - 60_000)).toBe(true);
  });

  it("is false without a readable date", () => {
    expect(inSetupWindow(null, at)).toBe(false);
    expect(inSetupWindow("not a date", at)).toBe(false);
  });
});
