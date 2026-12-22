import { afterEach, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { renderInRouter } from "../test/render";
import { found } from "../test/found";
import { Sheet } from "./index";

// The centred sheet with the keyboard up as the installed app on iOS
// (display-mode standalone) gives it: the visual viewport is shorter than the
// layout viewport and also scrolled down inside it (`offsetTop`), so the
// visible area runs from `offsetTop` to `offsetTop + height` in the layout's
// coordinates, where the fixed overlay is placed. The card stays inside that
// area, below the top safe-area inset, and a tall one scrolls inside it.

const WIDTH = 420;
const FULL = 900;
/** The status bar's safe-area inset, emulated where the browser can. */
const STATUS_BAR = 47;

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

class FakeViewport extends EventTarget {
  height = FULL;
  offsetTop = 0;
  scale = 1;
  /** The keyboard opens: the viewport shrinks to `height` and scrolls `offsetTop` down the layout. */
  keyboard(height: number, offsetTop: number) {
    this.height = height;
    this.offsetTop = offsetTop;
    this.dispatchEvent(new Event("resize"));
    this.dispatchEvent(new Event("scroll"));
  }
}

let restore: (() => void) | undefined;

/** A phone: a coarse pointer, and a stand-in for `window.visualViewport` (set before the sheet mounts). */
function fakePhone() {
  const media = window.matchMedia.bind(window);
  const matchSpy = vi
    .spyOn(window, "matchMedia")
    .mockImplementation((q) => (q.includes("pointer: coarse") ? { ...media(q), matches: true } : media(q)));
  const viewport = new FakeViewport();
  const own = Object.getOwnPropertyDescriptor(window, "visualViewport");
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  restore = () => {
    matchSpy.mockRestore();
    if (own) Object.defineProperty(window, "visualViewport", own);
    else delete (window as { visualViewport?: unknown }).visualViewport;
  };
  return viewport;
}

afterEach(async () => {
  restore?.();
  restore = undefined;
  await devtools().send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
});

function Harness({ lines }: { lines: number }) {
  return (
    <Sheet isOpen onOpenChange={() => undefined} title="Jot" placement="center">
      <textarea aria-label="What happened?" rows={1} />
      {Array.from({ length: lines }, (_, i) => (
        <p key={i} className="py-2">
          Line {i + 1}
        </p>
      ))}
    </Sheet>
  );
}

const panel = () => found(() => document.querySelector<HTMLElement>('[data-sheet="panel"]'));
const box = async () => (await panel()).getBoundingClientRect();

/** Opens the sheet on a phone with a status bar, focuses its field and brings the keyboard up. */
async function withKeyboard(lines: number, height: number, offsetTop: number) {
  const viewport = fakePhone();
  await devtools().send("Emulation.setSafeAreaInsetsOverride", { insets: { top: STATUS_BAR } });
  await renderInRouter(<Harness lines={lines} />, { width: WIDTH, height: FULL });
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
  await userEvent.click(page.getByRole("textbox", { name: "What happened?" }));
  viewport.keyboard(height, offsetTop);
  return panel();
}

test("with the keyboard up and the viewport scrolled, it sits below the top inset and above the keyboard", async () => {
  // Visible: layout 150 to 600; the keyboard covers 600 to 900. What's left
  // runs from the top inset to the 1rem gap above the keyboard.
  await withKeyboard(3, 450, 150);
  const middle = (150 + STATUS_BAR + 600 - 16) / 2;
  await expect
    .poll(async () => {
      const r = await box();
      return Math.abs(r.top + r.height / 2 - middle);
    })
    .toBeLessThanOrEqual(2);
  const rect = await box();
  expect(rect.top).toBeGreaterThanOrEqual(150 + STATUS_BAR);
  expect(rect.bottom).toBeLessThanOrEqual(600);
});

test("a card taller than the space left scrolls inside instead of rising above the top", async () => {
  const sheet = await withKeyboard(30, 450, 150);
  // Taller than the whole visible area, so it fills it and no more.
  await expect.poll(async () => (await box()).bottom).toBeLessThanOrEqual(600);
  const rect = await box();
  expect(rect.top).toBeGreaterThanOrEqual(150 + STATUS_BAR);
  expect(sheet.scrollHeight).toBeGreaterThan(sheet.clientHeight);
});

test("in a web view whose innerHeight shrinks by the scroll, a tall card still ends above the keyboard", async () => {
  // The iPhone app, measured: the fixed overlay keeps the layout's 900, but
  // `innerHeight` reads 900 less the 150 scrolled, as if nothing were covered.
  const innerHeight = vi.spyOn(window, "innerHeight", "get").mockReturnValue(FULL - 150);
  try {
    await withKeyboard(30, 450, 150);
    await expect.poll(async () => (await box()).bottom).toBeLessThanOrEqual(600);
    expect((await box()).top).toBeGreaterThanOrEqual(150 + STATUS_BAR);
  } finally {
    innerHeight.mockRestore();
  }
});
