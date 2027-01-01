import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, commands, page, userEvent } from "vitest/browser";
import { Link, Route, Routes } from "react-router";

import { renderInRouter, renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { fixClock } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { dismissToast, Sheet, toast, TOAST_TIMEOUT, ToastRegion } from "./index";

// The shared toasts (B-669): one queue, one region (toastStack.browser.test.tsx:
// several at once). Reduced motion is emulated from this
// file (Chrome DevTools), reset after each test.

/** Chrome DevTools, for media emulation (Vitest types the session loosely). */
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const reduceMotion = () =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

afterEach(async () => {
  document.documentElement.style.fontSize = "";
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
  await devtools().send("Animation.setPlaybackRate", { playbackRate: 1 });
});

const shown = (name: string) => page.getByRole("alertdialog", { name });
const toasts = () => document.querySelectorAll("[data-toast]").length;
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const seconds = (list: string) => list.split(",").map((s) => parseFloat(s));
const longest = (el: Element) => {
  const style = getComputedStyle(el);
  return Math.max(...seconds(style.transitionDuration), ...seconds(style.animationDuration));
};

/** A screen with a text field (the pointer rests on it, off the toasts), and the region. */
async function open() {
  const result = await renderInRouter(
    <>
      <label>
        Note <input name="note" />
      </label>
      <ToastRegion />
    </>,
  );
  await userEvent.hover(page.getByRole("textbox", { name: "Note" }));
  return result;
}

describe("the toast queue", () => {
  test("dismiss removes that one; dismissToast removes a waiting one without showing it", async () => {
    await open();
    const waiting = toast({ message: "Note deleted", timeout: null });
    const rest = ["Dose logged", "Tag removed", "Event saved"];
    for (const message of rest) toast({ message, timeout: null });
    for (const message of rest) await expect.element(shown(message)).toBeVisible();
    dismissToast(waiting);
    for (const message of rest) {
      await userEvent.click(shown(message).getByRole("button", { name: "Dismiss" }));
      await expect.element(shown(message)).not.toBeInTheDocument();
      expect(shown("Note deleted").query()).toBeNull();
    }
    await expect.poll(toasts).toBe(0);
    expect(document.querySelector("[data-toast-region]")).toBeNull();
  });

  test("Undo is an action before the others; each action runs once and closes the toast", async () => {
    await open();
    const undo = vi.fn();
    const details = vi.fn();
    const retire = vi.fn();
    const label = (b: Element) => b.textContent?.trim() || b.getAttribute("aria-label");
    const ask = (message: string) =>
      toast({
        message,
        timeout: null,
        undo,
        action: { label: "Add details", onAction: details },
        secondAction: { label: "Don't ask again", onAction: retire },
      });
    const press = async (message: string, name: string) => {
      const button = shown(message).getByRole("button", { name }).element() as HTMLButtonElement;
      button.click();
      button.click();
      await expect.element(shown(message)).not.toBeInTheDocument();
    };

    ask("Added Ibuprofen");
    await expect.element(shown("Added Ibuprofen")).toBeVisible();
    const buttons = shown("Added Ibuprofen").getByRole("button");
    await expect.element(buttons.first()).toHaveAccessibleName("Undo");
    expect(buttons.elements().map(label)).toEqual(["Undo", "Add details", "Don't ask again", "Dismiss"]);
    await press("Added Ibuprofen", "Add details");
    expect(details).toHaveBeenCalledOnce();
    expect(undo).not.toHaveBeenCalled();

    ask("Added Ibuprofen again");
    await expect.element(shown("Added Ibuprofen again")).toBeVisible();
    await press("Added Ibuprofen again", "Don't ask again");
    expect(retire).toHaveBeenCalledOnce();
    expect(details).toHaveBeenCalledOnce();
    expect(undo).not.toHaveBeenCalled();
  });

  test("a timeout closes it; a toast without one stays", async () => {
    await open();
    fixClock();
    toast({ message: "Waiting for a connection", timeout: null });
    await expect.element(shown("Waiting for a connection")).toBeVisible();
    await vi.advanceTimersByTimeAsync(10 * TOAST_TIMEOUT);
    await expect.element(shown("Waiting for a connection")).toBeVisible();

    toast({ message: "Saved" });
    await expect.element(shown("Saved")).toBeVisible();
    await vi.advanceTimersByTimeAsync(TOAST_TIMEOUT);
    await expect.element(shown("Saved")).not.toBeInTheDocument();
    // The one without a timeout still stays.
    await expect.element(shown("Waiting for a connection")).toBeVisible();
    await vi.advanceTimersByTimeAsync(10 * TOAST_TIMEOUT);
    await expect.element(shown("Waiting for a connection")).toBeVisible();
  });

  test("on exit it stays inert while it fades, then goes", async () => {
    await open();
    toast({ message: "Note deleted", timeout: null });
    await expect.element(shown("Note deleted")).toBeVisible();
    const el = shown("Note deleted").element() as HTMLElement;
    let inertWhileExiting: boolean | undefined;
    const observer = new MutationObserver(() => {
      if (inertWhileExiting === undefined && el.hasAttribute("data-exiting")) inertWhileExiting = el.inert;
    });
    observer.observe(el, { attributes: true });
    await userEvent.click(shown("Note deleted").getByRole("button", { name: "Dismiss" }));
    await expect.element(shown("Note deleted")).not.toBeInTheDocument();
    observer.disconnect();
    expect(inertWhileExiting).toBe(true);
  });

  test("on exit it goes though its fade never ends (a page drawing no frames)", async () => {
    await open();
    const id = toast({ message: "Note deleted", timeout: null });
    await expect.element(shown("Note deleted")).toBeVisible();
    // Every animation's clock stopped, as a hidden or starved page's is.
    await devtools().send("Animation.setPlaybackRate", { playbackRate: 0 });
    dismissToast(id);
    await expect.element(shown("Note deleted")).not.toBeInTheDocument();
  });

  test("with reduced motion it shows and goes at once", async () => {
    await reduceMotion();
    await open();
    const id = toast({ message: "Note deleted", timeout: null });
    await expect.element(shown("Note deleted")).toBeVisible();
    expect(longest(shown("Note deleted").element())).toBe(0);
    dismissToast(id);
    await nextFrame();
    expect(shown("Note deleted").query()).toBeNull();
  });
});

describe("toasts and the screen", () => {
  test("a toast shown, then a route change: it's still shown, though its screen has gone", async () => {
    const Screen = () => (
      <>
        <button type="button" onClick={() => toast({ message: "Note deleted", timeout: null })}>
          Delete
        </button>
        <Link to="/other">Other page</Link>
      </>
    );
    const { location } = await renderInRouter(
      <>
        <Routes>
          <Route path="/" element={<Screen />} />
          <Route path="/other" element={<p>The other page</p>} />
        </Routes>
        <ToastRegion />
      </>,
    );
    await userEvent.click(page.getByRole("button", { name: "Delete" }));
    await expect.element(shown("Note deleted")).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: "Other page" }));
    await expect.element(page.getByText("The other page")).toBeVisible();
    expect(location()).toBe("/other");
    await expect.element(shown("Note deleted")).toBeVisible();
  });

  test("focus stays in a text field while a toast appears; typing goes on into it", async () => {
    await open();
    const field = page.getByRole("textbox", { name: "Note" });
    await userEvent.click(field);
    await userEvent.keyboard("Slept");
    toast({
      message: "A new version is ready",
      action: { label: "Reload", onAction: () => {} },
      timeout: null,
    });
    await expect.element(shown("A new version is ready")).toBeVisible();
    await expect.element(page.getByRole("region", { name: /notification/i })).toBeVisible();
    await expect
      .element(shown("A new version is ready").getByRole("alert"))
      .toHaveTextContent("A new version is ready");
    expect(document.activeElement).toBe(field.element());
    await userEvent.keyboard(" well");
    await expect.element(field).toHaveValue("Slept well");
    expect(document.activeElement).toBe(field.element());
  });
});

describe("the toast's layout", () => {
  const LONG = "Want help setting up the care group, so that everyone knows where things are?";
  const WORD = "Supercalifragilisticexpialidocious".repeat(3);
  const two = {
    action: { label: "Open", onAction: () => {} },
    secondAction: { label: "Don't ask again", onAction: () => {} },
  };

  /** A still toast on a screen `width` wide, and where each of its parts is. */
  async function lay(width: number, content: Omit<Parameters<typeof toast>[0], "timeout">, large = false) {
    await reduceMotion();
    if (large) document.documentElement.style.fontSize = "200%";
    await renderInRouter(<ToastRegion />, { width });
    toast({ ...content, timeout: null });
    const it = shown(content.message);
    await expect.element(it).toBeVisible();
    const rect = (el: Element) => el.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(it.getByText(content.message).element());
    const lines = [...text.getClientRects()];
    const buttons = it.getByRole("button").elements();
    const x = it.getByRole("button", { name: "Dismiss" }).element();
    return {
      it,
      box: rect(it.element()),
      lines,
      buttons,
      actions: buttons.filter((b) => b !== x).map(rect),
      x: rect(x),
    };
  }
  type Laid = Awaited<ReturnType<typeof lay>>;
  const middle = (r: DOMRect) => r.top + r.height / 2;

  /** The x is at the top right, level with the first line, and clear of everything else. */
  function expectXAtTopRight({ box, lines, actions, x }: Laid) {
    expect(box.right - x.right, "x, from the right").toBeLessThanOrEqual(20);
    expect(x.top - box.top, "x, from the top").toBeLessThanOrEqual(20);
    const [first] = lines;
    expect(first && Math.abs(middle(first) - middle(x)), "x and the first line").toBeLessThanOrEqual(1.5);
    for (const r of [...lines, ...actions]) expect(r.right).toBeLessThanOrEqual(x.left);
  }

  function expectNoOverflow({ it, box, lines, buttons, actions, x }: Laid) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
    for (const r of [...lines, ...actions, x]) {
      expect(r.left).toBeGreaterThanOrEqual(box.left);
      expect(r.right).toBeLessThanOrEqual(box.right);
      expect(r.bottom).toBeLessThanOrEqual(box.bottom);
    }
    const whole = it.element();
    expect(whole.scrollWidth).toBeLessThanOrEqual(whole.clientWidth);
    expect(whole.scrollHeight).toBeLessThanOrEqual(whole.clientHeight);
    // A button's label or icon stays in it (its scroll size counts its tap area too, which reaches out of it).
    for (const button of buttons) {
      const inside = document.createRange();
      inside.selectNodeContents(button);
      const [own, held] = [button.getBoundingClientRect(), inside.getBoundingClientRect()];
      expect(held.left).toBeGreaterThanOrEqual(own.left);
      expect(held.right).toBeLessThanOrEqual(own.right);
      expect(held.top).toBeGreaterThanOrEqual(own.top);
      expect(held.bottom).toBeLessThanOrEqual(own.bottom);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  }

  function expectActionsBelow({ lines, actions }: Laid) {
    const last = Math.max(...lines.map((r) => r.bottom));
    for (const r of actions) expect(r.top).toBeGreaterThanOrEqual(last);
  }

  test("at 420px, two actions wrap together under a long message; Tab goes through them to the x", async () => {
    const laid = await lay(420, { message: LONG, ...two });
    expect(laid.actions).toHaveLength(2);
    expectXAtTopRight(laid);
    expectActionsBelow(laid);
    expectNoOverflow(laid);
    expect(new Set(laid.actions.map((r) => r.top)).size, "one row of actions").toBe(1);
    const { it, buttons } = laid;
    const names = ["Open", "Don't ask again", "Dismiss"];
    it.getByRole("button", { name: "Open" }).element().focus();
    for (const [i, name] of names.entries()) {
      if (i > 0) await userEvent.keyboard("{Tab}");
      expect(document.activeElement, name).toBe(buttons[i]);
      await expect.element(it.getByRole("button", { name })).toHaveFocus();
    }
  });

  test("at 420px, two actions that don't fit beside a short message wrap under it, not the x", async () => {
    const laid = await lay(420, { message: "Want help onboarding?", ...two });
    expect(laid.lines).toHaveLength(1);
    expectXAtTopRight(laid);
    expectActionsBelow(laid);
    expectNoOverflow(laid);
  });

  test.each([
    { width: 420, message: "Tag removed", two: false },
    { width: 320, message: "Medication removed from the list", two: true },
  ])(
    "at $width, each button takes a tap 21px above and below its middle",
    async ({ width, message, two }) => {
      await page.viewport(width, 800);
      await open();
      toast({
        message,
        timeout: null,
        undo: () => undefined,
        ...(two && { action: { label: "Add details to this one", onAction: () => undefined } }),
      });
      await expect.element(shown(message)).toBeVisible();
      for (const button of shown(message).getByRole("button").elements()) {
        const box = button.getBoundingClientRect();
        for (const off of [-21, 21])
          expect(
            document
              .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2 + off)
              ?.closest("button"),
          ).toBe(button);
      }
    },
  );

  test("at a desktop width, message, actions and x share one line", async () => {
    const laid = await lay(1280, { message: "Want help onboarding?", ...two });
    expect(laid.lines).toHaveLength(1);
    expectXAtTopRight(laid);
    expectNoOverflow(laid);
    for (const r of laid.actions) expect(Math.abs(middle(r) - middle(laid.x))).toBeLessThanOrEqual(1);
  });

  test("at 320px and 200% text, a long word wraps inside the toast", async () => {
    const laid = await lay(320, { message: WORD, ...two }, true);
    expectXAtTopRight(laid);
    expectActionsBelow(laid);
    expectNoOverflow(laid);
  });
});

describe("the room a toast takes at the page's end", () => {
  const SHORT = "Want help onboarding?";
  const LONG = "Want help setting up the care group, so that everyone knows where things are? ".repeat(2);
  const two = {
    action: { label: "Open", onAction: () => {} },
    secondAction: { label: "Don't ask again", onAction: () => {} },
  };

  /** A screen whose last control comes after `tall` pixels of other things. */
  const Screen = ({ tall }: { tall: number }) => (
    <main>
      <div data-filler="" style={{ height: tall }} />
      <button type="button" className="block h-12">
        Before it
      </button>
      <button type="button" className="block h-12">
        Delete care group
      </button>
    </main>
  );

  /** The screen, in the /app frame with its tab bar or alone, on a still device. */
  async function mount({ width = 420, bar = false, tall = 1500 } = {}) {
    await reduceMotion();
    const element = <Screen tall={tall} />;
    if (bar) {
      await renderWithDevice({
        route: { path: "/app/groups/:groupId/*", id: "screen", module: { default: () => element } },
        url: `/app/groups/${TEST_GROUP.id}/timeline`,
        frame: true,
        width,
      });
      await expect.element(getByCss("nav[data-tab-bar]")).toBeInTheDocument();
    } else {
      await renderInRouter(
        <>
          {element}
          <ToastRegion />
        </>,
        { width },
      );
    }
    await expect.element(last()).toBeInTheDocument();
    window.scrollTo(0, 0);
  }
  const last = () => page.getByRole("button", { name: "Delete care group" });
  const show = async (message = SHORT) => {
    const id = toast({ message, timeout: null, ...two });
    await expect.element(shown(message)).toBeVisible();
    return id;
  };
  const root = document.documentElement;
  const height = () => root.scrollHeight;
  const scrollToEnd = () => window.scrollTo(0, height());
  const rect = (el: Element) => el.getBoundingClientRect();
  const toastBox = () => rect(getByCss("[data-toast]").first().element());
  /** How far the last control's bottom is above the toast's top. */
  const clearance = () => toastBox().top - rect(last().element()).bottom;
  /** Scrolled to the end, the last control is above the toast (once its new size is followed, in the next frame). */
  const expectClear = () =>
    expect
      .poll(() => {
        scrollToEnd();
        return clearance();
      })
      .toBeGreaterThanOrEqual(0);
  const gone = () => expect.poll(toasts).toBe(0);

  const places = [
    { width: 420, bar: true },
    { width: 320, bar: false },
  ];

  test.each(places)(
    "at $width px, tab bar $bar: scrolled to its end, the last control is wholly above the toast",
    async ({ width, bar }) => {
      await mount({ width, bar });
      const before = height();
      const id = await show();
      await expectClear();
      dismissToast(id);
      await gone();
      expect(height()).toBe(before);
    },
  );

  test.each(places.slice(0, 1))(
    "at $width px, tab bar $bar: it clears a toast that grows, and the page gets its height back",
    async ({ width, bar }) => {
      await mount({ width, bar });
      const before = height();
      const first = await show();
      const small = toastBox().height;
      const second = await show(LONG);
      expect(toastBox().height).toBeGreaterThan(small);
      await expectClear();

      const one = toastBox().height;
      root.style.fontSize = "200%";
      expect(toastBox().height).toBeGreaterThan(one);
      await expectClear();

      // The same toast, small again, takes less.
      const large = height();
      root.style.fontSize = "";
      await expect.poll(height).toBeLessThan(large);
      await expectClear();

      dismissToast(second);
      await expect.element(shown(SHORT)).toBeVisible();
      dismissToast(first);
      await gone();
      expect(height()).toBe(before);
    },
  );

  test.each([800])("a page about as tall as the screen (%ipx) clears it too", async (tall) => {
    await mount({ tall });
    const before = height();
    const id = await show();
    await expectClear();
    dismissToast(id);
    await gone();
    expect(height()).toBe(before);
  });

  test.each([
    { ...places[0]!, y: 500, long: false },
    { ...places[1]!, y: 100_000, long: true },
  ])(
    "at $width px, tab bar $bar, scrolled to $y: showing a toast moves nothing (long first: $long)",
    async ({ width, bar, y, long }) => {
      await mount({ width, bar });
      if (long) {
        // A shorter toast over a longer one.
        await show(LONG);
      }
      window.scrollTo(0, y);
      await nextFrame();
      await nextFrame();
      const read = () => [window.scrollY, rect(last().element()).top, rect(getByCss("main").element()).top];
      const before = read();
      await show();
      expect(read()).toEqual(before);
      await nextFrame();
      await nextFrame();
      expect(read()).toEqual(before);
    },
  );

  test("closing one at the very end only gives its room back", async () => {
    await mount();
    const id = await show();
    const max = height();
    scrollToEnd();
    const from = window.scrollY;
    dismissToast(id);
    await gone();
    expect(from - window.scrollY).toBe(max - height());
  });

  test.each([{ width: 640, bar: true }])(
    "at $width px, tab bar route $bar: the page's height never changes",
    async ({ width, bar }) => {
      await mount({ width, bar });
      const before = height();
      const id = await show(LONG);
      await nextFrame();
      expect(height()).toBe(before);
      expect(getComputedStyle(root).scrollPaddingBottom).toBe("auto");
      dismissToast(id);
      await gone();
      expect(height()).toBe(before);
    },
  );

  test("tabbing to the last control, out of view, under the toast or above it, leaves it above the toast", async () => {
    await mount({ width: 420, bar: true });
    await show(LONG);
    // The page follows the toast's height a frame after it shows; no one tabs within that frame.
    await expectClear();
    const before = page.getByRole("button", { name: "Before it" }).element();
    const at = () => rect(last().element());
    for (const from of ["out of view", "under the toast", "above the toast"] as const) {
      if (from === "out of view") window.scrollTo(0, 0);
      else window.scrollBy(0, at().bottom - toastBox().top - (from === "under the toast" ? 40 : -20));
      if (from === "under the toast") {
        expect(at().bottom).toBeGreaterThan(toastBox().top);
        expect(at().bottom).toBeLessThanOrEqual(window.innerHeight);
      }
      before.focus({ preventScroll: true });
      await userEvent.keyboard("{Tab}");
      await expect.element(last()).toHaveFocus();
      await expect.poll(clearance, { message: from }).toBeGreaterThanOrEqual(0);
      expect(at().top, from).toBeGreaterThanOrEqual(0);
    }
  });

  test("print has no room for it", async () => {
    await mount();
    try {
      await commands.media("print");
      const before = height();
      await commands.media(null);
      await show();
      await commands.media("print");
      expect(height()).toBe(before);
    } finally {
      await commands.media(null);
    }
  });

  test("an open sheet keeps its size and scroll", async () => {
    await reduceMotion();
    await renderInRouter(
      <>
        <Sheet isOpen onOpenChange={() => {}} title="A sheet">
          <div style={{ height: 1500 }}>Its content</div>
        </Sheet>
        <ToastRegion />
      </>,
    );
    const sheet = getByCss('[role="dialog"]');
    await expect.element(sheet).toBeVisible();
    const read = () =>
      [sheet.element(), ...sheet.element().querySelectorAll("*")].map((el) => [
        JSON.stringify(rect(el)),
        el.scrollHeight,
        el.scrollTop,
      ]);
    await nextFrame();
    const before = read();
    toast({ message: SHORT, timeout: null, ...two });
    await expect.poll(toasts).toBe(1);
    await nextFrame();
    expect(read()).toEqual(before);
  });
});
