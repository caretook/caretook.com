import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { rgba } from "../../../test/contrast";
import { renderInRouter } from "../../../test/device";
import { found } from "../../../test/found";
import { Sheet } from "./index";

// Where a sheet sits: `placement="center"` is a card at every width, as tall
// as its content up to the space above the on-screen keyboard, its height
// following the content on `--motion`; the default stays full screen on
// phones. The keyboard is simulated as in the tab bar's tests: a coarse
// pointer and a stand-in `visualViewport` whose height the test shrinks.

const WIDTH = 420;
const FULL = 900;

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const reduceMotion = () =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

class FakeViewport extends EventTarget {
  height = FULL;
  offsetTop = 0;
  scale = 1;
  resize(height: number) {
    this.height = height;
    this.dispatchEvent(new Event("resize"));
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
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

/** A sheet whose content the test lengthens and shortens a line at a time. */
function Harness({ placement, lines: start = 1 }: { placement?: "full" | "center"; lines?: number }) {
  const [lines, setLines] = useState(start);
  return (
    <Sheet isOpen onOpenChange={() => undefined} title="Jot" placement={placement}>
      <textarea aria-label="What happened?" rows={1} />
      {Array.from({ length: lines }, (_, i) => (
        <p key={i} className="py-2">
          Line {i + 1}
        </p>
      ))}
      <button type="button" onClick={() => setLines((n) => n + 1)}>
        More
      </button>
      <button type="button" onClick={() => setLines((n) => Math.max(0, n - 1))}>
        Fewer
      </button>
    </Sheet>
  );
}

const panel = () => found(() => document.querySelector<HTMLElement>('[data-sheet="panel"]'));
const box = async () => (await panel()).getBoundingClientRect();
const seconds = (list: string) => list.split(",").map((s) => parseFloat(s));

const openSheet = async (props: Parameters<typeof Harness>[0] = {}) => {
  await renderInRouter(<Harness {...props} />, { width: WIDTH, height: FULL });
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
  return panel();
};

describe('placement="center"', () => {
  test("at phone width it is a card narrower than the viewport, its height its content's", async () => {
    const sheet = await openSheet({ placement: "center" });
    const rect = await box();
    expect(rect.width).toBeLessThan(WIDTH);
    expect(rect.left).toBeGreaterThan(0);
    expect(rect.height).toBeLessThan(FULL / 2);
    // Centred in the viewport.
    expect(Math.abs(rect.top + rect.height / 2 - FULL / 2)).toBeLessThanOrEqual(2);
    expect(sheet.scrollHeight).toBeLessThanOrEqual(sheet.clientHeight + 1);
  });

  test("adding lines grows it, removing them shrinks it, on --motion", async () => {
    await openSheet({ placement: "center" });
    const start = (await box()).height;

    await userEvent.click(page.getByRole("button", { name: "More" }));
    await userEvent.click(page.getByRole("button", { name: "More" }));
    // Each line is 40px: two more grow it by 80, one fewer takes 40 back.
    await expect.poll(async () => (await box()).height).toBeGreaterThan(start + 75);

    await userEvent.click(page.getByRole("button", { name: "Fewer" }));
    await expect.poll(async () => (await box()).height).toBeLessThan(start + 45);
    expect((await box()).height).toBeGreaterThan(start + 35);
  });

  test("with the keyboard up it sits in the space above it, and a long one scrolls inside it", async () => {
    const viewport = fakePhone();
    const sheet = await openSheet({ placement: "center", lines: 30 });
    // Taller than half the screen with no keyboard.
    await expect.poll(async () => (await box()).height).toBeGreaterThan(FULL / 2);

    await userEvent.click(page.getByRole("textbox", { name: "What happened?" }));
    viewport.resize(450);
    await expect.poll(async () => (await box()).bottom).toBeLessThanOrEqual(450);
    const rect = await box();
    expect(rect.top).toBeGreaterThan(0);
    expect(sheet.scrollHeight).toBeGreaterThan(sheet.clientHeight);

    // A short one is centred in that space.
    for (let i = 0; i < 29; i++) await userEvent.click(page.getByRole("button", { name: "Fewer" }));
    await expect.poll(async () => (await box()).height).toBeLessThan(300);
    await expect
      .poll(async () => {
        const r = await box();
        return Math.abs(r.top + r.height / 2 - 450 / 2);
      })
      .toBeLessThanOrEqual(2);

    // The keyboard goes: it is centred in the whole screen again.
    viewport.resize(FULL);
    await expect
      .poll(async () => {
        const r = await box();
        return Math.abs(r.top + r.height / 2 - FULL / 2);
      })
      .toBeLessThanOrEqual(2);
  });

  test("under reduced motion its height has no transition", async () => {
    await reduceMotion();
    const sheet = await openSheet({ placement: "center" });
    expect(seconds(getComputedStyle(sheet).transitionDuration)).toEqual([0]);
    const start = (await box()).height;
    await userEvent.click(page.getByRole("button", { name: "More" }));
    // The next frame already has the new height.
    await expect.poll(async () => (await box()).height).toBeGreaterThan(start);
    expect(seconds(getComputedStyle(sheet).transitionDuration)).toEqual([0]);
  });
});

test("the default placement is still the full screen below sm", async () => {
  await openSheet();
  const rect = await box();
  expect(rect.width).toBe(WIDTH);
  expect(rect.height).toBe(FULL);
  expect(rect.top).toBe(0);
});

// Every placement's mask: a translucent dark tint of primary over a blur, not plain black.
test.each(["center", "full"] as const)(
  'placement="%s": the mask is a blurred dark tint of primary',
  async (placement) => {
    await openSheet({ placement });
    const overlay = await found(() => document.querySelector<HTMLElement>('[data-sheet="overlay"]'));
    const style = getComputedStyle(overlay);
    expect(style.backdropFilter).toMatch(/blur\(/);
    const [r, g, b, a] = rgba(style.backgroundColor);
    expect(a).toBeGreaterThan(0.3);
    expect(a).toBeLessThan(0.6);
    // Tinted: its channels differ, as plain black's don't; dark: none past half.
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeGreaterThan(10);
    expect(Math.max(r, g, b)).toBeLessThan(128);
  },
);

// A card's title and Close sit in its top padding, so content that is one box
// is as far from the top edge as from the sides and bottom.
describe("a sheet holding just one box", () => {
  function OneBox({ placement, inset }: { placement?: "full" | "center"; inset?: "narrow" }) {
    return (
      <Sheet isOpen onOpenChange={() => undefined} title="Jot" placement={placement} inset={inset}>
        <div data-testid="box" className="h-24" />
      </Sheet>
    );
  }

  async function gaps(placement: "full" | "center" | undefined, width: number, inset?: "narrow") {
    await renderInRouter(<OneBox placement={placement} inset={inset} />, { width, height: FULL });
    await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
    const edge = await box();
    const inner = (
      await found(() => document.querySelector<HTMLElement>('[data-testid="box"]'))
    ).getBoundingClientRect();
    const heading = page.getByRole("heading", { name: "Jot" }).element().getBoundingClientRect();
    const close = page.getByRole("button", { name: "Close" }).element();
    const button = close.getBoundingClientRect();
    const icon = (await found(() => close.querySelector("svg"))).getBoundingClientRect();
    const hit = getComputedStyle(close, "::before");
    const hitW = parseFloat(hit.width);
    const hitH = parseFloat(hit.height);
    const centreX = button.left + button.width / 2;
    const centreY = button.top + button.height / 2;
    return {
      top: inner.top - edge.top,
      left: inner.left - edge.left,
      right: edge.right - inner.right,
      bottom: edge.bottom - inner.bottom,
      heading,
      icon,
      hit: {
        width: hitW,
        height: hitH,
        top: centreY - hitH / 2,
        bottom: centreY + hitH / 2,
        left: centreX - hitW / 2,
        right: centreX + hitW / 2,
      },
      edge,
      inner,
    };
  }

  const expectEven = (g: Awaited<ReturnType<typeof gaps>>) => {
    expect(Math.abs(g.top - g.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.right - g.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.bottom - g.left)).toBeLessThanOrEqual(1);
    // The title and Close are above the box, in the top padding, never over it.
    expect(g.heading.height).toBeGreaterThan(0);
    expect(g.heading.top).toBeGreaterThanOrEqual(g.edge.top);
    expect(g.heading.bottom).toBeLessThanOrEqual(g.inner.top);
    // The title mirrors Close: outside the box, as far from its edge as the X.
    expect(Math.abs(g.heading.left - g.edge.left - (g.edge.right - g.icon.right))).toBeLessThanOrEqual(1);
    expect(g.heading.left).toBeLessThan(g.inner.left);
    // Close's tap area is 44px, inside the card and clear of the box.
    expect(g.hit.width).toBeGreaterThanOrEqual(44);
    expect(g.hit.height).toBeGreaterThanOrEqual(44);
    expect(g.hit.top).toBeGreaterThanOrEqual(g.edge.top - 0.5);
    expect(g.hit.right).toBeLessThanOrEqual(g.edge.right + 0.5);
    expect(g.hit.bottom).toBeLessThanOrEqual(g.inner.top + 0.5);
  };

  test('placement="center": the box is evenly spaced, the title row in the top padding', async () => {
    expectEven(await gaps("center", WIDTH));
  });

  test('inset="narrow": at phone width 16px at the sides and bottom, the title row in the top 44px', async () => {
    const g = await gaps("center", WIDTH, "narrow");
    for (const side of [g.left, g.right, g.bottom]) expect(Math.round(side)).toBe(16);
    expect(Math.round(g.top)).toBe(44);
    expect(g.heading.bottom).toBeLessThanOrEqual(g.inner.top);
    expect(g.hit.bottom).toBeLessThanOrEqual(g.inner.top + 0.5);
  });

  test("the default placement does the same from sm, where it is a card", async () => {
    expectEven(await gaps(undefined, 800));
  });

  test("below sm the full screen keeps its narrow insets, the title row above the box", async () => {
    const g = await gaps(undefined, WIDTH);
    expect(g.left).toBeLessThan(20);
    expect(g.heading.bottom).toBeLessThanOrEqual(g.inner.top);
    expect(g.hit.width).toBeGreaterThanOrEqual(44);
    expect(g.hit.height).toBeGreaterThanOrEqual(44);
    expect(g.hit.top).toBeGreaterThanOrEqual(g.edge.top);
    expect(g.hit.bottom).toBeLessThanOrEqual(g.inner.top + 0.5);
  });
});
