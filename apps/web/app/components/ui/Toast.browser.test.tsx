import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, commands, page, userEvent } from "vitest/browser";
import { Link, Route, Routes } from "react-router";

import { over, ratio, rgba, surfaceContrast, surfaceOf, textContrast, textOf } from "../../../test/contrast";
import { renderInRouter, renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { fixClock } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import { dismissToast, Sheet, toast, TOAST_TIMEOUT, ToastRegion } from "./index";

// The shared toasts (B-669): one queue, one region, one toast at a time (the
// newest; older ones wait behind it). Reduced motion is emulated from this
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
});

const shown = (name: string) => page.getByRole("alertdialog", { name });
const toasts = () => document.querySelectorAll("[data-toast]").length;
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const seconds = (list: string) => list.split(",").map((s) => parseFloat(s));
const longest = (el: Element) => {
  const style = getComputedStyle(el);
  return Math.max(...seconds(style.transitionDuration), ...seconds(style.animationDuration));
};

/** The ring drawn round a toast's action. */
const ringOf = (button: Element) => {
  const wrap = button.closest("[data-toast-action]");
  return wrap ? getComputedStyle(wrap).boxShadow : "";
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

/** The most toasts on screen at once while `run` runs. */
async function mostAtOnce(run: () => Promise<void>) {
  let most = toasts();
  const observer = new MutationObserver(() => (most = Math.max(most, toasts())));
  observer.observe(document.body, { subtree: true, childList: true });
  try {
    await run();
  } finally {
    observer.disconnect();
  }
  return most;
}

describe("the toast queue", () => {
  test("two toasts never overlap: the newest shows, the older waits and comes back when it goes", async () => {
    await open();
    const most = await mostAtOnce(async () => {
      toast({ message: "Note deleted", timeout: null });
      await expect.element(shown("Note deleted")).toBeVisible();
      toast({ message: "Dose logged", timeout: null });
      await expect.element(shown("Dose logged")).toBeVisible();
      expect(shown("Note deleted").query()).toBeNull();
      await userEvent.click(shown("Dose logged").getByRole("button", { name: "Dismiss" }));
      await expect.element(shown("Note deleted")).toBeVisible();
      expect(shown("Dose logged").query()).toBeNull();
    });
    expect(most).toBe(1);
  });

  test("dismiss removes that one; dismissToast removes a waiting one without showing it", async () => {
    await open();
    const first = toast({ message: "Note deleted", timeout: null });
    toast({ message: "Dose logged", timeout: null });
    await expect.element(shown("Dose logged")).toBeVisible();
    dismissToast(first);
    await userEvent.click(shown("Dose logged").getByRole("button", { name: "Dismiss" }));
    await expect.element(shown("Dose logged")).not.toBeInTheDocument();
    await expect.poll(toasts).toBe(0);
    expect(document.querySelector("[data-toast-region]")).toBeNull();
  });

  test("an action runs once and closes the toast; Undo is an action before it", async () => {
    await open();
    const undo = vi.fn();
    const details = vi.fn();
    toast({ message: "Added Ibuprofen", undo, action: { label: "Add details", onAction: details } });
    const buttons = shown("Added Ibuprofen").getByRole("button");
    await expect.element(buttons.first()).toHaveAccessibleName("Undo");
    expect(buttons.elements().map((b) => b.textContent?.trim() || b.getAttribute("aria-label"))).toEqual([
      "Undo",
      "Add details",
      "Dismiss",
    ]);
    const button = shown("Added Ibuprofen")
      .getByRole("button", { name: "Add details" })
      .element() as HTMLButtonElement;
    button.click();
    button.click();
    await expect.element(shown("Added Ibuprofen")).not.toBeInTheDocument();
    expect(details).toHaveBeenCalledOnce();
    expect(undo).not.toHaveBeenCalled();
  });

  test("a second action shows after the first; each runs once and closes the toast", async () => {
    await open();
    const openIt = vi.fn();
    const retire = vi.fn();
    const ask = () =>
      toast({
        message: "Want help onboarding?",
        timeout: null,
        action: { label: "Open", onAction: openIt },
        secondAction: { label: "Don't ask again", onAction: retire },
      });
    const names = () =>
      shown("Want help onboarding?")
        .getByRole("button")
        .elements()
        .map((b) => b.textContent?.trim() || b.getAttribute("aria-label"));
    const press = async (name: string) => {
      const button = shown("Want help onboarding?")
        .getByRole("button", { name })
        .element() as HTMLButtonElement;
      button.click();
      button.click();
      await expect.element(shown("Want help onboarding?")).not.toBeInTheDocument();
    };

    ask();
    await expect.element(shown("Want help onboarding?")).toBeVisible();
    expect(names()).toEqual(["Open", "Don't ask again", "Dismiss"]);
    await press("Don't ask again");
    expect(retire).toHaveBeenCalledOnce();
    expect(openIt).not.toHaveBeenCalled();

    ask();
    await expect.element(shown("Want help onboarding?")).toBeVisible();
    await press("Open");
    expect(openIt).toHaveBeenCalledOnce();
    expect(retire).toHaveBeenCalledOnce();
  });

  test("Undo and the first action are primary and ringed; the second is neither", async () => {
    await open();
    const noop = () => {};
    toast({
      message: "Want help onboarding?",
      timeout: null,
      undo: noop,
      action: { label: "Open", onAction: noop },
      secondAction: { label: "Don't ask again", onAction: noop },
    });
    const it = shown("Want help onboarding?");
    for (const name of ["Undo", "Open"]) {
      const button = it.getByRole("button", { name });
      await expect.element(button).toHaveClass("btn-primary");
      expect(ringOf(button.element()), name).toContain("0px 0px 0px 1px");
    }
    const second = it.getByRole("button", { name: "Don't ask again" });
    await expect.element(second).toHaveClass("btn-ghost");
    await expect.element(second).not.toHaveClass("btn-primary");
    expect(ringOf(second.element())).toBe("none");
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
    // The one without a timeout is back, and still stays.
    await expect.element(shown("Waiting for a connection")).toBeVisible();
    await vi.advanceTimersByTimeAsync(10 * TOAST_TIMEOUT);
    await expect.element(shown("Waiting for a connection")).toBeVisible();
  });

  test("it fades in, and out on --motion: it stays inert for the fade, then goes", async () => {
    await open();
    toast({ message: "Note deleted", timeout: null });
    await expect.element(shown("Note deleted")).toBeVisible();
    const el = shown("Note deleted").element();
    expect(getComputedStyle(el).animationName).toBe("fade-in");
    let exit: { animation: string; duration: string; inert: boolean; at: number } | undefined;
    let removedAt = NaN;
    const observer = new MutationObserver(() => {
      if (!exit && el.hasAttribute("data-exiting")) {
        const style = getComputedStyle(el);
        exit = {
          animation: style.animationName,
          duration: style.animationDuration,
          inert: (el as HTMLElement).inert,
          at: performance.now(),
        };
      }
      if (Number.isNaN(removedAt) && !el.isConnected) removedAt = performance.now();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    await userEvent.click(shown("Note deleted").getByRole("button", { name: "Dismiss" }));
    await expect.element(shown("Note deleted")).not.toBeInTheDocument();
    observer.disconnect();
    expect(exit).toMatchObject({ animation: "fade-out", duration: "0.24s", inert: true });
    expect(removedAt - (exit?.at ?? NaN)).toBeGreaterThanOrEqual(200);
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
    expect(document.activeElement).toBe(field.element());
    await userEvent.keyboard(" well");
    await expect.element(field).toHaveValue("Slept well");
    expect(document.activeElement).toBe(field.element());
  });

  test("the region is a named landmark and the message a live alert", async () => {
    await open();
    toast({ message: "Note deleted", timeout: null });
    await expect.element(page.getByRole("region", { name: /notification/i })).toBeVisible();
    await expect.element(shown("Note deleted").getByRole("alert")).toHaveTextContent("Note deleted");
  });
});

describe.each(["light", "dark"] as const)("the toast's look in %s", (theme) => {
  /** A toast with two actions, still, with the page and a card to compare it with. */
  const open = async () => {
    await reduceMotion();
    await renderInRouter(
      <>
        <div className="bg-base-200" data-surface="page" />
        <div className="bg-base-100" data-surface="card" />
        <ToastRegion />
      </>,
      { theme },
    );
    toast({
      message: "Want help onboarding?",
      timeout: null,
      action: { label: "Open", onAction: () => {} },
      secondAction: { label: "Don't ask again", onAction: () => {} },
    });
    const shownToast = shown("Want help onboarding?");
    await expect.element(shownToast).toBeVisible();
    return shownToast;
  };
  /** A colour expression's paint, resolved where the toast is. */
  const paint = (host: Element, color: string) => {
    const probe = document.createElement("i");
    probe.style.backgroundColor = color;
    host.append(probe);
    const painted = rgba(getComputedStyle(probe).backgroundColor);
    probe.remove();
    return painted;
  };

  test("text, actions and the x read against an opaque fill, in every state", async () => {
    const shownToast = await open();
    const box = shownToast.element();
    const fill = rgba(getComputedStyle(box).backgroundColor);
    expect(fill[3], "the fill is opaque").toBe(1);
    expect(getComputedStyle(box).opacity).toBe("1");

    const measured: [name: string, contrast: number, min: number][] = [
      ["text", textContrast(shownToast.getByText("Want help onboarding?").element()), 4.5],
    ];
    for (const name of ["Open", "Don't ask again"]) {
      const button = shownToast.getByRole("button", { name }).element();
      const second = name === "Don't ask again";
      const edge = over(paint(box, "var(--toast-ring)"), fill);
      // The first's ring is what the token says, and goes all the way round the button.
      const wrap = button.closest("[data-toast-action]");
      if (second) expect(ringOf(button), name).toBe("none");
      else expect(ringOf(button), name).toContain("0px 0px 0px 1px");
      expect(wrap?.getBoundingClientRect()).toEqual(button.getBoundingClientRect());
      const read = (state: string) => {
        measured.push([`${name}, label, ${state}`, textContrast(button), 4.5]);
        // A ghost button needs no edge or fill of its own.
        if (second) return;
        measured.push([
          `${name}, edge or fill, ${state}`,
          Math.max(surfaceContrast(button, box), ratio(edge, fill)),
          3,
        ]);
      };
      console.info(theme, name, "fill alone", surfaceContrast(button, box).toFixed(2));
      read("rest");
      await userEvent.hover(button);
      read("hover");
      (button as HTMLElement).focus({ focusVisible: true } as FocusOptions);
      const outline = rgba(getComputedStyle(button).outlineColor);
      measured.push([`${name}, focus ring`, ratio(outline, fill), 3]);
      if (!second) continue;
      // Pressed, read while it is down.
      let pressed = false;
      button.addEventListener("mousedown", () => {
        pressed = button.matches(":active");
        if (pressed) read("pressed");
      });
      // Not through to the app: the toast stays to be measured.
      button.addEventListener("click", (e) => e.stopPropagation(), { capture: true });
      await userEvent.click(button);
      expect(pressed, "pressed while measured").toBe(true);
    }
    const x = shownToast.getByRole("button", { name: "Dismiss" }).element();
    measured.push(["x", ratio(textOf(x), fill), 3]);
    await userEvent.hover(x);
    measured.push(["x, hover", textContrast(x), 3]);

    console.info(theme, JSON.stringify(measured.map(([name, n]) => [name, Math.round(n * 100) / 100])));
    for (const [name, contrast, min] of measured) {
      expect.soft(contrast, `${name}, ${theme}`).toBeGreaterThanOrEqual(min);
    }
  });

  test("it is the nav's tint on the bar's surface, and neither the page's colour nor a card's", async () => {
    const box = (await open()).element();
    const fill = rgba(getComputedStyle(box).backgroundColor);
    for (const surface of ["page", "card"]) {
      const other = surfaceOf(getByCss(`[data-surface="${surface}"]`).element());
      console.info(theme, surface, ratio(fill, other).toFixed(2));
      expect(ratio(fill, other), surface).toBeGreaterThanOrEqual(1.15);
    }
    // The share of `primary` is read back from the nav's own fill, so neither can change alone.
    const share = Math.round(paint(box, "var(--nav-current-fill)")[3] * 100);
    expect(fill).toEqual(
      paint(box, `color-mix(in oklab, var(--color-primary) ${share}%, var(--tab-bar-surface))`),
    );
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
    for (const el of [it.element(), ...buttons]) {
      expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
      expect(el.scrollHeight).toBeLessThanOrEqual(el.clientHeight);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  }

  function expectActionsBelow({ lines, actions }: Laid) {
    const last = Math.max(...lines.map((r) => r.bottom));
    for (const r of actions) expect(r.top).toBeGreaterThanOrEqual(last);
  }

  test.each([420, 320])("at %ipx, two actions wrap together under a long message", async (width) => {
    const laid = await lay(width, { message: LONG, ...two });
    expect(laid.actions).toHaveLength(2);
    expectXAtTopRight(laid);
    expectActionsBelow(laid);
    expectNoOverflow(laid);
    expect(new Set(laid.actions.map((r) => r.top)).size, "one row of actions").toBe(1);
  });

  test("at 420px, two actions that don't fit beside a short message wrap under it, not the x", async () => {
    const laid = await lay(420, { message: "Want help onboarding?", ...two });
    expect(laid.lines).toHaveLength(1);
    expectXAtTopRight(laid);
    expectActionsBelow(laid);
    expectNoOverflow(laid);
  });

  test.each([
    ["no action at 420px", 420, {}],
    ["one short action at 420px", 420, { undo: () => {} }],
    ["two actions at a desktop width", 1280, two],
  ])("%s: message, actions and x share one line", async (_name, width, actions) => {
    const laid = await lay(width, { message: "Want help onboarding?", ...actions });
    expect(laid.lines).toHaveLength(1);
    expectXAtTopRight(laid);
    expectNoOverflow(laid);
    for (const r of laid.actions) expect(Math.abs(middle(r) - middle(laid.x))).toBeLessThanOrEqual(1);
    // As tall as its x, its padding (8px each) and its edges: nothing wrapped.
    expect(laid.box.height).toBeCloseTo(laid.x.height + 18, 0);
  });

  test.each(
    [420, 320].flatMap((width) =>
      [WORD, LONG].flatMap((message) => [100, 200].map((size) => ({ width, message, size }))),
    ),
  )("at $width px, $size% text, $message: it wraps inside the toast", async ({ width, message, size }) => {
    const laid = await lay(width, { message, ...two }, size === 200);
    expectXAtTopRight(laid);
    expectActionsBelow(laid);
    expectNoOverflow(laid);
  });

  test("Tab goes through the actions and then the x, and each keeps its size", async () => {
    const { it, buttons, actions, x } = await lay(420, { message: LONG, ...two });
    const names = ["Open", "Don't ask again", "Dismiss"];
    it.getByRole("button", { name: "Open" }).element().focus();
    for (const [i, name] of names.entries()) {
      if (i > 0) await userEvent.keyboard("{Tab}");
      expect(document.activeElement, name).toBe(buttons[i]);
      await expect.element(it.getByRole("button", { name })).toHaveFocus();
    }
    for (const r of actions) expect(r.height).toBe(32);
    expect([x.width, x.height]).toEqual([32, 32]);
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
  const toastBox = () => rect(getByCss("[data-toast]").element());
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

  const places = [420, 320].flatMap((width) => [true, false].map((bar) => ({ width, bar })));

  test.each(places)(
    "at $width px, tab bar $bar: scrolled to its end, the last control is wholly above the toast",
    async ({ width, bar }) => {
      await mount({ width, bar });
      const before = height();
      const id = await show();
      scrollToEnd();
      expect(clearance()).toBeGreaterThanOrEqual(0);
      // Only what the toast needs: no wide empty strip under the last control.
      expect(clearance()).toBeLessThanOrEqual(24);
      dismissToast(id);
      await gone();
      expect(height()).toBe(before);
    },
  );

  test.each(places)(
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

  test.each([700, 800, 860])("a page about as tall as the screen (%ipx) clears it too", async (tall) => {
    await mount({ tall });
    const before = height();
    const id = await show();
    scrollToEnd();
    expect(clearance()).toBeGreaterThanOrEqual(0);
    dismissToast(id);
    await gone();
    expect(height()).toBe(before);
  });

  test.each(
    places.flatMap((place) =>
      [0, 500, 100_000].flatMap((y) => [false, true].map((long) => ({ ...place, y, long }))),
    ),
  )(
    "at $width px, tab bar $bar, scrolled to $y: showing a toast moves nothing (long first: $long)",
    async ({ width, bar, y, long }) => {
      await mount({ width, bar });
      if (long) {
        // A shorter toast over a longer one: the room the first took stays.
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

  test.each([640, 1280].flatMap((width) => [true, false].map((bar) => ({ width, bar }))))(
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

  test.each(
    places.flatMap((place) =>
      (["out of view", "under the toast", "above the toast"] as const).map((from) => ({ ...place, from })),
    ),
  )(
    "at $width px, tab bar $bar: tabbing to the last control, $from, leaves it above the toast",
    async ({ width, bar, from }) => {
      await mount({ width, bar });
      await show(LONG);
      const before = page.getByRole("button", { name: "Before it" }).element();
      const at = () => rect(last().element());
      if (from === "out of view") window.scrollTo(0, 0);
      else window.scrollBy(0, at().bottom - toastBox().top - (from === "under the toast" ? 40 : -20));
      if (from === "under the toast") {
        expect(at().bottom).toBeGreaterThan(toastBox().top);
        expect(at().bottom).toBeLessThanOrEqual(window.innerHeight);
      }
      before.focus({ preventScroll: true });
      await userEvent.keyboard("{Tab}");
      await expect.element(last()).toHaveFocus();
      await expect.poll(clearance).toBeGreaterThanOrEqual(0);
      expect(at().top).toBeGreaterThanOrEqual(0);
    },
  );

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
