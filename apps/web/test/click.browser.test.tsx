import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { tapGuard } from "~/lib/scan/tapGuard";
import { realGuard, shortGuard } from "./holdTimers";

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

test("a press that hides its target, still in the page, has done its work", async () => {
  await render(<button onPointerDown={(e) => (e.currentTarget.style.display = "none")}>Go</button>);
  await userEvent.click(go());
  await expect.element(page.getByText("Go")).not.toBeVisible();
});

test("the scan guard is short, or its own length when asked, and another timer as long keeps its time", () => {
  const short = tapGuard.ms;
  realGuard();
  const own = tapGuard.ms;
  expect(short).toBeLessThan(own);
  // The spy goes under whatever `shortGuard` puts on the page's timers, so it sees the time a timer really gets.
  const timer = vi.spyOn(window, "setTimeout");
  shortGuard();
  clearTimeout(setTimeout(() => undefined, own));
  expect(timer).toHaveBeenCalledWith(expect.any(Function), own);
});

test("a link that wraps is pressed on its first line, where the middle of its lines together is on neither", async () => {
  const onClick = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
  await render(
    <p style={{ width: 300 }}>
      <span style={{ display: "inline-block", width: 250 }}>Before</span>{" "}
      <a href="#there" onClick={onClick}>
        Go there
      </a>
    </p>,
  );
  const link = page.getByRole("link", { name: "Go there" });
  const { left, top, width, height } = link.element().getBoundingClientRect();
  expect(link.element().getClientRects()).toHaveLength(2);
  expect(document.elementFromPoint(left + width / 2, top + height / 2)).not.toBe(link.element());
  const presses = vi.fn(real);
  commands.pressAt = presses;
  await userEvent.click(link);
  expect(presses).toHaveBeenCalledOnce();
  expect(onClick).toHaveBeenCalledOnce();
});

test("a link that wraps, its pressed line moved from under the mouse, fails the test", async () => {
  const onClick = vi.fn();
  await render(
    <p style={{ width: 300 }}>
      <span style={{ display: "inline-block", width: 250 }}>Before</span>{" "}
      <a
        href="#there"
        onClick={onClick}
        onPointerDown={(e) => {
          (e.currentTarget.previousElementSibling as HTMLElement).style.width = "270px";
        }}
      >
        Go there
      </a>
    </p>,
  );
  const link = page.getByRole("link", { name: "Go there" });
  await expect(userEvent.click(link)).rejects.toThrow("moved between its press and its release");
  expect(link.element().getClientRects()).toHaveLength(2);
  expect(onClick).not.toHaveBeenCalled();
});
