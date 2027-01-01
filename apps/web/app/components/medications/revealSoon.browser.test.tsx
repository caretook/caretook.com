import { expect, onTestFinished, test, vi } from "vitest";
import { revealSoon } from "./revealSoon";

/** A form of two fields, the second asked for, with the page's frames kept for the test to run. */
const asked = () => {
  let next: FrameRequestCallback | null = null;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => ((next = run), 1));
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => void (next = null));
  const form = document.createElement("form");
  form.innerHTML = '<input name="first" /><input name="wanted" />';
  document.body.append(form);
  const stop = revealSoon({ current: form }, '[name="wanted"]');
  onTestFinished(() => {
    stop();
    form.remove();
    vi.restoreAllMocks();
  });
  const first = form.querySelector<HTMLInputElement>('[name="first"]')!;
  return { first, wanted: form.querySelector('[name="wanted"]'), frame: () => next?.(0) };
};

test("the field takes the focus from one the sheet gave it to", () => {
  const { first, wanted, frame } = asked();
  first.focus();
  frame();
  expect(document.activeElement).toBe(wanted);
});

test.each(["pointerdown", "keydown"])(
  "a field the person went to by a %s before the first frame keeps the focus",
  (type) => {
    const { first, frame } = asked();
    first.dispatchEvent(new Event(type, { bubbles: true }));
    first.focus();
    frame();
    expect(document.activeElement).toBe(first);
  },
);

test("a frame that comes once the time is up, as in a tab left and come back to, moves nothing", () => {
  const { first, frame } = asked();
  first.focus();
  const now = performance.now();
  vi.spyOn(performance, "now").mockReturnValue(now + 60_000);
  frame();
  expect(document.activeElement).toBe(first);
});
