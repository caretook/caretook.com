import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ratio, rgba } from "@caretook/ui/test";
import { renderInRouter } from "../../../test/device";
import { ScanLight } from "./ScanLight";

vi.mock("~/lib/native/textCapture", () => ({
  setLight: (on: boolean) => Promise.resolve(on),
  watchLight: () => () => {},
}));

afterEach(() => document.documentElement.removeAttribute("data-theme"));

// It stands over the camera's picture, dark in either theme: a dark button there reads as off (B-4685).
test.each(["light", "dark"])(
  "in the %s theme the light's button is bright on and dark off",
  async (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    await renderInRouter(<ScanLight shown onTap={() => {}} onTold={() => {}} />);
    const button = page.getByRole("button");
    /** The fill against black: 1 is black, 21 white. */
    const bright = () => ratio(rgba(getComputedStyle(button.element()).backgroundColor), [0, 0, 0, 255]);
    await expect.poll(bright).toBeLessThan(4);
    await userEvent.click(button);
    await expect.element(button).toHaveAttribute("aria-pressed", "true");
    await expect.poll(bright).toBeGreaterThan(10);
  },
);
