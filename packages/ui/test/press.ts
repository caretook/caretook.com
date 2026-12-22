// A control held down, as under a finger, and how it looks then: the real
// pointer by Chrome DevTools, as nothing scripted sets `:active`.
import { cdp } from "vitest/browser";

/** Chrome DevTools (Vitest types the session loosely). */
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const lookOf = (el: Element, part?: string) => {
  const { backgroundColor, color, opacity } = getComputedStyle(el, part);
  return { backgroundColor, color, opacity };
};

/**
 * `el`'s look (or `shows`', what changes when it's pressed, or that one's `part`,
 * such as `::before` of a link stretched over its row) with the pointer
 * resting on it, then held down on it. The pointer lets go elsewhere, so
 * nothing is clicked. Under reduced motion, so no colour is caught mid-fade.
 */
export async function heldLook(el: Element, shows: Element = el, part?: string) {
  const send = (params: object) =>
    devtools().send("Input.dispatchMouseEvent", { button: "left", clickCount: 1, ...params });
  await devtools().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  // DevTools takes points of the whole page; the test is in a frame of it.
  const frame = window.frameElement?.getBoundingClientRect();
  const scale = frame ? frame.width / window.innerWidth : 1;
  const box = el.getBoundingClientRect();
  const point = {
    x: (frame?.left ?? 0) + (box.left + box.width / 2) * scale,
    y: (frame?.top ?? 0) + (box.top + box.height / 2) * scale,
  };
  try {
    await send({ type: "mouseMoved", button: "none", ...point });
    await nextFrame();
    const rest = lookOf(shows, part);
    await send({ type: "mousePressed", ...point });
    await nextFrame();
    const held = lookOf(shows, part);
    return { rest, held };
  } finally {
    await send({ type: "mouseMoved", x: 0, y: 0 });
    await send({ type: "mouseReleased", x: 0, y: 0 });
    await devtools().send("Emulation.setEmulatedMedia", { features: [] });
  }
}
