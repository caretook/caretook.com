import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, useLocation } from "react-router";
import { TEST_GROUP } from "../../../../test/fixtures";
import { TabNav } from "~/components/ui";
import { renderInRouter } from "../../../../test/device";
import { useLayoutEffect } from "react";
import { useKeyboardOpen } from "~/lib/app-shell/keyboard";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { TabBar } from "./SectionNav";

// B-664: the phone tab bar hides while the on-screen keyboard is open. The
// keyboard is simulated: a coarse pointer (`matchMedia`) and a stand-in
// `visualViewport` whose height the test shrinks and restores.

const G = TEST_GROUP.id;
const TIMELINE = `/app/groups/${G}/timeline`;
const FULL = 900;

class FakeViewport extends EventTarget {
  height = FULL;
  scale = 1;
  resize(height: number) {
    this.height = height;
    this.dispatchEvent(new Event("resize"));
  }
}

let viewport: FakeViewport;
let restore: () => void;

/** A phone: a coarse pointer, and `viewport` standing in for `window.visualViewport`. */
function fakePhone({ coarse = true, withViewport = true } = {}) {
  const media = window.matchMedia.bind(window);
  const matchSpy = vi
    .spyOn(window, "matchMedia")
    .mockImplementation((q) => (q.includes("pointer: coarse") ? { ...media(q), matches: coarse } : media(q)));
  viewport = new FakeViewport();
  const own = Object.getOwnPropertyDescriptor(window, "visualViewport");
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    get: () => (withViewport ? viewport : null),
  });
  restore = () => {
    matchSpy.mockRestore();
    if (own) Object.defineProperty(window, "visualViewport", own);
    else delete (window as { visualViewport?: unknown }).visualViewport;
  };
}

beforeEach(async () => {
  await page.viewport(420, FULL);
});

afterEach(() => restore());

function Probe() {
  const open = useKeyboardOpen();
  return (
    <>
      <input aria-label="Note" />
      <input type="checkbox" aria-label="Done" />
      <button type="button">Elsewhere</button>
      <output data-keyboard>{open ? "open" : "closed"}</output>
    </>
  );
}

const keyboard = () => document.querySelector("[data-keyboard]")?.textContent;

describe("useKeyboardOpen", () => {
  test("open for a focused text field with a shrunk viewport; closed after blur or when the viewport restores", async () => {
    fakePhone();
    await render(<Probe />);
    expect(keyboard()).toBe("closed");

    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    // Focus alone, before the keyboard has shrunk the viewport, isn't enough.
    expect(keyboard()).toBe("closed");
    viewport.resize(450);
    await expect.poll(keyboard).toBe("open");

    // The keyboard dismissed with the field still focused.
    viewport.resize(FULL);
    await expect.poll(keyboard).toBe("closed");

    viewport.resize(450);
    await expect.poll(keyboard).toBe("open");
    await userEvent.click(page.getByRole("button", { name: "Elsewhere" }));
    await expect.poll(keyboard).toBe("closed");
  });

  test("a fine pointer reads no viewport height on focus, and the hook stays closed", async () => {
    fakePhone({ coarse: false });
    let reads = 0;
    Object.defineProperty(viewport, "height", {
      configurable: true,
      get: () => {
        // Only the hook's reads count (React Aria reads the height on focus too).
        if (new Error().stack?.includes("/app-shell/keyboard")) reads += 1;
        return FULL;
      },
    });
    await render(<Probe />);
    const mounted = reads;
    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    await userEvent.click(page.getByRole("button", { name: "Elsewhere" }));
    expect(reads).toBe(mounted);
    expect(keyboard()).toBe("closed");
  });

  test("a checkbox never counts (a fine pointer is keyboard.test.ts)", async () => {
    fakePhone();
    await render(<Probe />);
    viewport.resize(450);
    await userEvent.click(page.getByRole("checkbox", { name: "Done" }));
    // The same viewport with a text field focused opens it, so the hook was listening.
    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    await expect.poll(keyboard).toBe("open");
    await userEvent.click(page.getByRole("checkbox", { name: "Done" }));
    await expect.poll(keyboard).toBe("closed");
  });

  test("without visualViewport, a focused text field on a coarse pointer is enough", async () => {
    fakePhone({ withViewport: false });
    await render(<Probe />);
    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    await expect.poll(keyboard).toBe("open");
    await userEvent.click(page.getByRole("button", { name: "Elsewhere" }));
    await expect.poll(keyboard).toBe("closed");
  });
});

function Frame() {
  const { pathname } = useLocation();
  return (
    <>
      <input aria-label="Note" />
      <button type="button">Elsewhere</button>
      <TabBar groupId={G} pathname={pathname} jot />
    </>
  );
}

const bar = () => document.querySelector<HTMLElement>("nav[data-tab-bar]");
const circle = () => document.querySelector<HTMLElement>("[data-tab-bar-jot]");

describe("the tab bar", () => {
  test("hides off-screen with its Jot circle, inert and aria-hidden, while the keyboard is open, and comes back after", async () => {
    fakePhone();
    const Stub = createRoutesStub([{ path: "/app/groups/:groupId/timeline", Component: Frame }]);
    await render(<Stub initialEntries={[TIMELINE]} />);
    await expect.element(page.getByRole("navigation", { name: "Group sections" })).toBeVisible();
    expect(bar()?.inert).toBe(false);

    await userEvent.click(page.getByRole("textbox", { name: "Note" }));
    viewport.resize(450);
    await expect.poll(() => bar()?.hasAttribute("data-keyboard-open")).toBe(true);
    expect(bar()?.inert).toBe(true);
    expect(bar()?.getAttribute("aria-hidden")).toBe("true");
    expect(page.getByRole("navigation", { name: "Group sections" }).query()).toBeNull();
    // Slid below the bottom of the window.
    await expect.poll(() => bar()?.getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight);
    // The raised circle too, whole.
    await expect.poll(() => circle()?.getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight);

    await userEvent.click(page.getByRole("button", { name: "Elsewhere" }));
    await expect.poll(() => bar()?.hasAttribute("data-keyboard-open")).toBe(false);
    expect(bar()?.inert).toBe(false);
    expect(bar()?.hasAttribute("aria-hidden")).toBe(false);
    await expect.poll(() => bar()?.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    await expect.element(page.getByRole("navigation", { name: "Group sections" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: JOT, exact: true })).toBeVisible();
  });
});

describe("the tab bar's scroll into view", () => {
  test("a tab out of a narrow strip's view scrolls in after paint, and mounting reads no layout before it", async () => {
    const names = ["scrollWidth", "clientWidth", "offsetLeft", "offsetWidth"] as const;
    const reads = { before: 0, after: 0 };
    let painted = false;
    const spies = names.map((name) => {
      const proto = [HTMLElement.prototype, Element.prototype].find((p) =>
        Object.getOwnPropertyDescriptor(p, name),
      )!;
      const own = Object.getOwnPropertyDescriptor(proto, name)!;
      Object.defineProperty(proto, name, {
        configurable: true,
        get(this: HTMLElement) {
          if (this.closest("nav[aria-label='Strip tabs']")) reads[painted ? "after" : "before"] += 1;
          return own.get!.call(this) as number;
        },
      });
      return () => Object.defineProperty(proto, name, own);
    });
    function AfterBar() {
      // Runs in the commit, after the bar's own layout effect: later reads are passive effects.
      useLayoutEffect(() => {
        painted = true;
      }, []);
      return null;
    }
    try {
      const tabs = ["One", "Two", "Three", "Four", "Five", "Six"].map((label) => ({
        label: label + " tab long enough",
        to: "/t/" + label,
      }));
      await renderInRouter(
        <div style={{ width: 200 }}>
          <TabNav label="Strip tabs" tabs={tabs} />
          <AfterBar />
        </div>,
        { url: "/t/Six" },
      );
      expect(reads.before).toBe(0);
      const strip = document.querySelector<HTMLElement>("nav[aria-label='Strip tabs']")!;
      await expect.poll(() => strip.scrollLeft).toBeGreaterThan(0);
    } finally {
      spies.forEach((undo) => undo());
    }
  });
});
