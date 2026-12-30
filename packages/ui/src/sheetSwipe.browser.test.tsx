import type { ComponentProps, ReactNode } from "react";

import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { found } from "../test/found";
import { renderInRouter } from "../test/render";
import { Button, Sheet } from "./index";

// Swiping a full sheet down on a phone closes it as Close does (B-4852). The
// touches are the browser's own (DevTools), so its scrolling and its presses
// take part.

const WIDTH = 420;
const HEIGHT = 900;

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const panel = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const overlay = () => document.querySelector<HTMLElement>('[data-sheet="overlay"]');
const asked = () => document.querySelector("dialog[open]") !== null;
const top = () => Math.round(panel()?.getBoundingClientRect().top ?? NaN);
const field = () => page.getByRole("textbox", { name: "Name" });

type Point = { x: number; y: number };

/** A point of this frame as DevTools counts it. */
const outside = ({ x, y }: Point) => {
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  return { x: (frame?.left ?? 0) + x * scale, y: (frame?.top ?? 0) + y * scale };
};
/**
 * When the next touch happens, in seconds. The test moves it on, so how fast a drag is doesn't hang on the
 * machine. It starts at now: started from an older time, the flick wasn't seen as one.
 */
let clock = 0;
const startClock = () => (clock = (performance.timeOrigin + performance.now()) / 1000);
const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...points: Point[]) =>
  devtools().send("Input.dispatchTouchEvent", {
    type,
    timestamp: (clock += 0.016),
    touchPoints: points.map((point, id) => ({ ...outside(point), id })),
  });
/** The finger stays where it is a while. */
const holdStill = () => void (clock += 1);

/** One finger down at `from`, moved by `by` in steps, and left there. */
async function pull(from: Point, by: Partial<Point>, steps = 8) {
  await touch("touchStart", from);
  for (let i = 1; i <= steps; i++) {
    const part = i / steps;
    await touch("touchMove", { x: from.x + (by.x ?? 0) * part, y: from.y + (by.y ?? 0) * part });
  }
}
/** Pulled, held still so it is no flick, and let go. */
async function swipe(from: Point, by: Partial<Point>) {
  await pull(from, by);
  holdStill();
  await touch("touchEnd");
}

const middle = (el: Element): Point => {
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};
const BODY: Point = { x: 200, y: 200 };
const FAR = { y: 400 };

const pressed = vi.fn();
function Harness({
  children,
  lines = 0,
  ...sheet
}: Partial<ComponentProps<typeof Sheet>> & { children?: ReactNode; lines?: number }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <p>The page under it</p>
      <Sheet title="Edit" isOpen={open} onOpenChange={setOpen} {...sheet}>
        <label>
          Name <input name="name" defaultValue="Fictional name" className="input" />
        </label>
        <p className="py-8">Fictional words to pull on</p>
        <Button onClick={pressed}>Press me</Button>
        {children}
        {Array.from({ length: lines }, (_, i) => (
          <p key={i} className="py-2">
            Line {i + 1}
          </p>
        ))}
      </Sheet>
    </>
  );
}

async function open(props: Parameters<typeof Harness>[0] = {}, width = WIDTH) {
  pressed.mockClear();
  startClock();
  await renderInRouter(<Harness {...props} />, { width, height: HEIGHT });
  await expect.element(page.getByRole("dialog", { name: "Edit" })).toBeVisible();
  await expect.poll(() => overlay() && getComputedStyle(overlay()!).opacity).toBe("1");
  return found(panel);
}

/** In its place, open, with nothing of the swipe left on it. */
async function stays(at = 0) {
  await expect.poll(top).toBe(at);
  await expect.poll(() => panel()?.dataset.swipe).toBeUndefined();
  expect(overlay()?.hasAttribute("data-closing")).toBe(false);
  expect(overlay()?.dataset.swipe).toBeUndefined();
}

afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

describe("a full sheet on a phone", () => {
  test("follows the finger, the dimming thinner with it, and closes past a third of the way", async () => {
    const onOpenChange = vi.fn();
    function Counted() {
      const [isOpen, setOpen] = useState(true);
      return (
        <Harness
          isOpen={isOpen}
          onOpenChange={(next) => {
            onOpenChange(next);
            setOpen(next);
          }}
        />
      );
    }
    startClock();
    await renderInRouter(<Counted />, { width: WIDTH, height: HEIGHT });
    await expect.poll(() => overlay() && getComputedStyle(overlay()!).opacity).toBe("1");
    const dim = getComputedStyle(await found(overlay)).backgroundColor;
    await pull(BODY, FAR);
    await expect.poll(top).toBe(400);
    expect(getComputedStyle(await found(overlay)).backgroundColor).not.toBe(dim);
    holdStill();
    await touch("touchEnd");
    await expect.poll(panel).toBeNull();
    expect(onOpenChange.mock.calls).toEqual([[false]]);
  });

  test("springs back after a short pull, and one pulled down and up again", async () => {
    await open();
    await swipe(BODY, { y: 150 });
    await stays();
    await pull(BODY, FAR);
    await touch("touchMove", { x: BODY.x, y: BODY.y + 60 });
    holdStill();
    await touch("touchEnd");
    await stays();
  });

  test("a flick closes it, short as it is", async () => {
    await open();
    await pull(BODY, { y: 120 }, 3);
    await touch("touchEnd");
    await expect.poll(panel).toBeNull();
  });

  test("the title row pulls it too, scrolled down as it may be", async () => {
    const sheet = await open({ lines: 60 });
    sheet.scrollTop = 6;
    await swipe(middle(await found(() => document.querySelector("[data-sheet-title]"))), FAR);
    await expect.poll(panel).toBeNull();
  });

  test("a changed form springs back and asks; Keep editing keeps the words, Discard closes", async () => {
    await open({ guardChanges: true });
    await userEvent.fill(field(), "Changed");
    await swipe(BODY, FAR);
    await expect.poll(asked).toBe(true);
    await stays();
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.poll(asked).toBe(false);
    await expect.element(field()).toHaveValue("Changed");

    await swipe(BODY, FAR);
    await expect.poll(asked).toBe(true);
    await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await expect.poll(panel).toBeNull();
  });

  test("a pull that starts on a button presses nothing; a tap still does", async () => {
    await open();
    const button = page.getByRole("button", { name: "Press me" });
    await swipe(middle(button.element()), { y: 100 });
    await stays();
    const close = page.getByRole("button", { name: "Close" });
    await swipe(middle(close.element()), { y: 100 });
    await stays();
    expect(pressed).not.toHaveBeenCalled();
    await touch("touchStart", middle(button.element()));
    await touch("touchEnd");
    await expect.poll(() => pressed.mock.calls.length).toBe(1);
  });

  test("a scrolled sheet scrolls, and a list inside it that has scrolled does", async () => {
    const sheet = await open({
      lines: 60,
      children: (
        <ul aria-label="Inner" style={{ height: 120, overflowY: "auto" }}>
          <li style={{ height: 900 }}>A long fictional list</li>
        </ul>
      ),
    });
    const inner = await found(() => document.querySelector<HTMLElement>('[aria-label="Inner"]'));
    inner.scrollTop = 500;
    await swipe(middle(inner), FAR);
    await stays();
    sheet.scrollTop = 700;
    await swipe(BODY, FAR);
    await stays();
    expect(sheet.scrollTop).toBeLessThan(700);
  });

  test("a field, a slider and a picture that moves keep their own drag", async () => {
    await open({
      children: (
        <>
          <input type="range" aria-label="How much" className="block" />
          <div data-testid="picture" className="h-40 touch-none">
            A picture
          </div>
        </>
      ),
    });
    for (const el of [
      field().element(),
      page.getByRole("slider").element(),
      page.getByTestId("picture").element(),
    ]) {
      await pull(middle(el), FAR);
      expect(top()).toBe(0);
      await touch("touchEnd");
      await stays();
    }
  });

  test("a sideways drag, a drag up first, or a second finger is no swipe", async () => {
    await open();
    await swipe(BODY, { x: 200, y: 150 });
    await stays();

    await touch("touchStart", BODY);
    await touch("touchMove", { x: BODY.x, y: BODY.y - 40 });
    await touch("touchMove", { x: BODY.x, y: BODY.y + 400 });
    await touch("touchEnd");
    await stays();

    await pull(BODY, FAR);
    await touch("touchStart", { x: BODY.x, y: BODY.y + 400 }, { x: 80, y: 700 });
    await touch("touchEnd");
    await stays();
  });

  test("a save under way takes no swipe", async () => {
    await open({ children: <Button busy>Save</Button> });
    await swipe(BODY, FAR);
    await stays();
  });

  test("with the keyboard up the first pull only puts it away", async () => {
    const own = Object.getOwnPropertyDescriptor(window, "visualViewport");
    const viewport = Object.assign(new EventTarget(), { height: HEIGHT, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
    try {
      await open();
      await userEvent.click(field());
      viewport.height = 500;
      await swipe(BODY, FAR);
      await stays();
      await expect.element(field()).not.toHaveFocus();
      viewport.height = HEIGHT;
      await swipe(BODY, FAR);
      await expect.poll(panel).toBeNull();
    } finally {
      if (own) Object.defineProperty(window, "visualViewport", own);
      else delete (window as { visualViewport?: unknown }).visualViewport;
    }
  });

  test("under reduced motion nothing slides, and it closes at the same places", async () => {
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await open();
    await swipe(BODY, { y: 150 });
    await stays();
    await pull(BODY, FAR);
    expect(top()).toBe(0);
    holdStill();
    await touch("touchEnd");
    await expect.poll(panel).toBeNull();
  });

  test("a caller that keeps it open gets it back in its place", async () => {
    const onOpenChange = vi.fn();
    await open({ isOpen: true, onOpenChange });
    await swipe(BODY, FAR);
    await expect.poll(() => onOpenChange.mock.calls.length).toBe(1);
    await stays();
  });
});

test.each([
  ["a centred card", { placement: "center" }, WIDTH],
  ["a sheet a tap outside doesn't close", { outsideCloses: false }, WIDTH],
  ["a full sheet from sm, a card there", {}, 800],
] as const)("%s takes no swipe", async (_, props, width) => {
  await open(props, width);
  const at = top();
  await swipe(middle(page.getByText("Fictional words to pull on").element()), { y: 350 });
  await stays(at);
});
