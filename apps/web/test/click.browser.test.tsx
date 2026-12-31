import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { LEAVE_MS } from "~/lib/core/useHold";
import { tapGuard } from "~/lib/scan/tapGuard";
import { realGuard } from "./holdTimers";

// What a click (`click.ts`) does when its one press goes astray, and the scan guard's short time (`holdTimers.ts`).

const real = commands.pressAt;
beforeEach(() => void vi.restoreAllMocks());
afterEach(() => void (commands.pressAt = real));

const go = () => page.getByRole("button", { name: "Go" });

test("a press this page never hears is made again: one click", async () => {
  const onClick = vi.fn();
  await render(<button onClick={onClick}>Go</button>);
  const presses = vi.fn<typeof real>(() => Promise.resolve());
  commands.pressAt = (x, y) => (presses.mock.calls.length ? real(x, y) : presses(x, y));
  await userEvent.click(go());
  expect(presses).toHaveBeenCalledOnce();
  expect(onClick).toHaveBeenCalledOnce();
});

test("presses that keep missing a target ready at once end with the time, and the click is Playwright's", async () => {
  const onClick = vi.fn();
  await render(<button onClick={onClick}>Go</button>);
  const heard = vi.fn();
  document.body.addEventListener("pointerdown", heard, { once: true });
  const presses = vi.fn<typeof real>(() => {
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    return Promise.resolve();
  });
  commands.pressAt = presses;
  await userEvent.click(go());
  expect(presses.mock.calls.length).toBeGreaterThan(1);
  expect(heard).not.toHaveBeenCalledWith(expect.objectContaining({ isTrusted: false }));
  expect(onClick).toHaveBeenCalledOnce();
});

test("a target that moves away under the mouse, so nothing is clicked, fails the test", async () => {
  const onClick = vi.fn();
  await render(
    <button onClick={onClick} onPointerDown={(e) => (e.currentTarget.style.marginTop = "300px")}>
      Go
    </button>,
  );
  await expect(userEvent.click(go())).rejects.toThrow("moved between its press and its release");
  expect(onClick).not.toHaveBeenCalled();
});

test("a press that covers its target or takes it away has done its work", async () => {
  await render(
    <button
      onPointerDown={() => {
        const cover = document.createElement("div");
        cover.dataset.cover = "";
        cover.style.cssText = "position:fixed;inset:0";
        document.body.append(cover);
      }}
    >
      Go
    </button>,
  );
  await userEvent.click(go());
  const cover = document.querySelector<HTMLElement>("[data-cover]")!;
  cover.addEventListener("pointerdown", () => cover.remove());
  await userEvent.click(cover);
  expect(document.querySelector("[data-cover]")).toBeNull();
});

test("the scan guard is short, or its own length when asked, and a todo's leave as long keeps its time", () => {
  expect(tapGuard.ms).toBe(35);
  realGuard();
  expect(tapGuard.ms).toBe(LEAVE_MS);
  const timer = vi.spyOn(window, "setTimeout");
  clearTimeout(setTimeout(() => undefined, LEAVE_MS));
  expect(timer).toHaveBeenCalledWith(expect.any(Function), LEAVE_MS);
});
