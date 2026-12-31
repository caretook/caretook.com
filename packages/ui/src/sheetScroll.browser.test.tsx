import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { cdp, page } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { found } from "../test/found";
import { Sheet } from "./index";

// A full sheet opened over a page scrolled down opens at its top: its title
// and first field on screen, its body unscrolled. In the installed app on
// iOS the visible area can sit a few hundred pixels down inside the layout
// viewport that `position: fixed` places against (after the keyboard, or
// with it up, as Jot's Edit opens a sheet); a sheet laid out from the
// layout's top then opens with its top above the screen, as if scrolled
// down. The visible area is a stand-in `visualViewport`, as in
// sheetPlacement's tests.

const WIDTH = 420;
const FULL = 900;
const DOWN = 300;

class FakeViewport extends EventTarget {
  height = FULL - DOWN;
  offsetTop = DOWN;
  scale = 1;
}

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
  window.scrollTo(0, 0);
});

/** A long page with a button, far down it, that opens a sheet with a field at its top and more than a screen below. */
function ScrolledPage() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div style={{ height: 2400 }} />
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <div style={{ height: 2400 }} />
      <Sheet isOpen={open} onOpenChange={() => undefined} title="Edit symptom">
        <label>
          Symptom <input name="symptomName" />
        </label>
        {Array.from({ length: 30 }, (_, i) => (
          <p key={i} className="py-2">
            Line {i + 1}
          </p>
        ))}
      </Sheet>
    </>
  );
}

test("a full sheet opened over a scrolled page, the visible area down inside the layout, opens at its top: title and first field on screen, its body unscrolled", async () => {
  const viewport = new FakeViewport();
  const own = Object.getOwnPropertyDescriptor(window, "visualViewport");
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  restore = () => {
    if (own) Object.defineProperty(window, "visualViewport", own);
    else delete (window as { visualViewport?: unknown }).visualViewport;
  };
  await renderInRouter(<ScrolledPage />, { width: WIDTH, height: FULL });
  window.scrollTo(0, 2000);
  // A tap where it is, with no scroll to it first.
  (page.getByRole("button", { name: "Open" }).element() as HTMLElement).click();
  await expect.element(page.getByRole("dialog", { name: "Edit symptom" })).toBeVisible();
  const panel = await found(() => document.querySelector<HTMLElement>('[data-sheet="panel"]'));
  expect(scrollY).toBe(2000);

  await expect.poll(() => Math.round(panel.getBoundingClientRect().top)).toBeGreaterThanOrEqual(DOWN);
  const title = page.getByRole("heading", { name: "Edit symptom" }).element().getBoundingClientRect();
  const field = page.getByRole("textbox", { name: "Symptom" }).element().getBoundingClientRect();
  expect(title.top).toBeGreaterThanOrEqual(DOWN);
  expect(field.bottom).toBeLessThanOrEqual(FULL);
  expect(panel.scrollTop).toBe(0);
  // It still reaches the bottom of the screen.
  expect(Math.round(panel.getBoundingClientRect().bottom)).toBe(FULL);
});

test("scrolled, a full sheet's content is cut off below the phone's status bar, whose strip is the sheet itself", async () => {
  const devtools = cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
  const STATUS_BAR = 47;
  await devtools.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: STATUS_BAR } });
  try {
    await renderInRouter(<ScrolledPage />, { width: WIDTH, height: FULL });
    (page.getByRole("button", { name: "Open" }).element() as HTMLElement).click();
    const panel = await found(() => document.querySelector<HTMLElement>('[data-sheet="panel"]'));
    const field = await found(() => panel.querySelector("input"));
    // Scrolled until the field stands level with the clock.
    panel.scrollTop = field.getBoundingClientRect().top - STATUS_BAR / 3;
    const box = field.getBoundingClientRect();
    expect(box.top).toBeLessThan(STATUS_BAR);
    const [x, y] = [box.left + 5, box.top + 5];
    // The sheet has the touch there (a swipe down begins on it), not the field that scrolled away.
    await expect.poll(() => document.elementFromPoint(x, y)).toBe(panel);
    // A field brought into view stops below the clock.
    field.scrollIntoView({ block: "start" });
    expect(Math.round(field.getBoundingClientRect().top)).toBeGreaterThanOrEqual(STATUS_BAR);
  } finally {
    await devtools.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  }
});
