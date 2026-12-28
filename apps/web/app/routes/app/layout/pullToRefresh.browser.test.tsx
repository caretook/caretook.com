import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import { STANDALONE_QUERY } from "./PullToRefresh";
import { PULL_SURFACE } from "./PullToRefreshView";
import { pullRefresh } from "./usePullToRefresh";

// B-1047: the installed app (display-mode standalone) has no reload control,
// so the frame reloads on a pull down from the top of the page. The display
// mode is stubbed (`matchMedia`), the reload too, and the finger is a
// synthetic one-touch drag.

const restores: (() => void)[] = [];
afterEach(() => {
  while (restores.length) restores.pop()?.();
});

/** `matchMedia` answering the standalone query with `standalone`. */
function displayMode(standalone: boolean) {
  const media = window.matchMedia.bind(window);
  const spy = vi.spyOn(window, "matchMedia").mockImplementation((q) =>
    q === STANDALONE_QUERY
      ? Object.assign(new EventTarget(), {
          matches: standalone,
          media: q,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
        })
      : media(q),
  );
  restores.push(() => spy.mockRestore());
}

function stubReload() {
  const reload = vi.spyOn(pullRefresh, "reload").mockImplementation(() => {});
  restores.push(() => reload.mockRestore());
  return reload;
}

/** The page tall enough to scroll; back to the top afterwards. */
function tallPage() {
  document.body.style.minHeight = "3000px";
  restores.push(() => {
    window.scrollTo(0, 0);
    document.body.style.minHeight = "";
  });
}

/** The screen; in the installed app, once the pull's code has loaded and listens. */
async function show() {
  const added = vi.spyOn(window, "addEventListener");
  restores.push(() => added.mockRestore());
  const screen = await renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    fixtures: [fx.note({ text: "Slept well" })],
  });
  if (window.matchMedia(STANDALONE_QUERY).matches)
    await vi.waitFor(() => expect(added.mock.calls.map(([type]) => type)).toContain("touchstart"));
  return screen;
}

const touch = (target: Element, y: number) => new Touch({ identifier: 1, target, clientX: 200, clientY: y });

/** One finger from y=200 down by `by` px, in steps, released at the end unless `release` is false. */
function drag(target: Element, by: number, { release = true } = {}) {
  const fire = (type: string, touches: Touch[], changed: Touch) =>
    target.dispatchEvent(
      new TouchEvent(type, { touches, changedTouches: [changed], bubbles: true, cancelable: true }),
    );
  const first = touch(target, 200);
  fire("touchstart", [first], first);
  let last = first;
  for (let step = 1; step <= 4; step++) {
    last = touch(target, 200 + (by * step) / 4);
    fire("touchmove", [last], last);
  }
  if (release) fire("touchend", [], last);
}

const pullTarget = () => page.getByText("Slept well").element();
const indicator = () => document.querySelector("[data-pull-refresh]");
/** The indicator's state: pulling, armed (letting go reloads) or refreshing. */
const pullState = () => indicator()?.getAttribute("data-pull-refresh") ?? null;

/** The theme's colour for a `bg-*` or `text-*` class, read off a probe. */
const tokenColor = (className: string) => {
  const probe = document.createElement("div");
  probe.className = className;
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const color = className.startsWith("text-") ? style.color : style.backgroundColor;
  probe.remove();
  return color;
};
/** What a pull uncovers above the page: the root's own background. */
const rootColor = () => getComputedStyle(document.documentElement).backgroundColor;
/** The browser's own bounce at the page's edge: `none` where the pull listens. */
const bounce = () => getComputedStyle(document.documentElement).overscrollBehaviorY;

describe("pull to refresh in the installed app", () => {
  // B-1154: the whole frame follows the pull, the header and the tab bar with
  // the screen, and the indicator sits in the strip uncovered above them.
  const frameTops = () =>
    ["header", "main", "[data-tab-bar]"].map(
      (s) => document.querySelector(s)?.getBoundingClientRect().top ?? NaN,
    );
  /** The header's own transform: `none` between pulls. */
  const headerTransform = () => getComputedStyle(document.querySelector("header") as Element).transform;

  test("the frame attaches its touch listener; a short pull shows the indicator and goes; the frame moves together mid-pull and comes back; a second finger, an inner list, a sheet or a scrolled page don't reload", async () => {
    displayMode(true);
    const reload = stubReload();
    tallPage();
    const added = vi.spyOn(window, "addEventListener");
    restores.push(() => added.mockRestore());
    await show();
    await expect.element(page.getByText("Slept well")).toBeVisible();
    expect(added.mock.calls.filter(([type]) => type === "touchstart")).toHaveLength(1);

    // A short pull shows the indicator but doesn't reload, and the indicator goes.
    drag(pullTarget(), 60, { release: false });
    await expect.poll(pullState).toBe("pulling");
    drag(pullTarget(), 60);
    await expect.poll(indicator).toBeNull();
    expect(reload).not.toHaveBeenCalled();

    // Mid-pull the header, the screen and the tab bar move down together.
    await expect.element(page.getByRole("navigation", { name: "Group sections" })).toBeVisible();
    await expect.poll(headerTransform).toBe("none");
    const rest = frameTops();
    drag(pullTarget(), 300, { release: false });
    await expect.poll(pullState).toBe("armed");
    const [first = NaN, ...others] = frameTops().map((top, i) => top - (rest[i] ?? NaN));
    expect(first).toBeGreaterThan(50);
    for (const by of others) expect(Math.abs(by - first)).toBeLessThanOrEqual(1);

    // The indicator is in the uncovered strip, above the moved header.
    const chip = indicator()!.firstElementChild!.getBoundingClientRect();
    expect(chip.top).toBeGreaterThanOrEqual(0);
    expect(chip.bottom).toBeLessThanOrEqual(document.querySelector("header")!.getBoundingClientRect().top);

    // A second finger drops the armed pull, and a later tap doesn't reload.
    const target = pullTarget();
    const fire = (type: string, touches: Touch[], changed: Touch) =>
      target.dispatchEvent(
        new TouchEvent(type, { touches, changedTouches: [changed], bubbles: true, cancelable: true }),
      );
    const one = touch(target, 500);
    const second = new Touch({ identifier: 2, target, clientX: 260, clientY: 300 });
    fire("touchstart", [one, second], second);
    await expect.poll(indicator).toBeNull();
    fire("touchend", [one], second);
    fire("touchend", [], one);
    const tap = touch(target, 200);
    fire("touchstart", [tap], tap);
    fire("touchend", [], tap);
    expect(reload).not.toHaveBeenCalled();

    // A cancelled pull eases everything back to rest, untransformed.
    drag(pullTarget(), 300, { release: false });
    await expect.poll(pullState).toBe("armed");
    const cancel = touch(pullTarget(), 500);
    pullTarget().dispatchEvent(
      new TouchEvent("touchcancel", { touches: [], changedTouches: [cancel], bubbles: true }),
    );
    await expect.poll(() => document.documentElement.dataset.pull ?? null).toBeNull();
    expect(frameTops()).toEqual(rest);
    expect(headerTransform()).toBe("none");

    // A pull inside a scrolled inner list doesn't reload.
    const list = document.createElement("div");
    list.style.cssText = "height: 100px; overflow-y: auto";
    const inner = document.createElement("p");
    inner.style.height = "1000px";
    inner.textContent = "A long inner list";
    list.append(inner);
    document.querySelector("main")?.append(list);
    restores.push(() => list.remove());
    list.scrollTop = 200;
    drag(inner, 300);
    expect(reload).not.toHaveBeenCalled();
    list.remove();

    // With a sheet open a pull doesn't reload.
    await userEvent.click(page.getByRole("button", { name: "Probe actions" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Open the sheet" }));
    const sheet = page.getByRole("dialog", { name: "Probe sheet" });
    await expect.element(sheet).toBeVisible();
    drag(sheet.element(), 300);
    expect(reload).not.toHaveBeenCalled();
    expect(indicator()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.element(sheet).not.toBeInTheDocument();

    // A pull that starts scrolled down doesn't reload.
    window.scrollTo(0, 400);
    await expect.poll(() => window.scrollY).toBeGreaterThan(0);
    drag(pullTarget(), 300);
    expect(reload).not.toHaveBeenCalled();
    expect(indicator()).toBeNull();
  });

  test("a pull from the top past the threshold shows the indicator and reloads on release, and the frame stays down at the threshold with the indicator above the header", async () => {
    displayMode(true);
    const reload = stubReload();
    await show();
    await expect.element(page.getByText("Slept well")).toBeVisible();
    const rest = frameTops();
    drag(pullTarget(), 300, { release: false });
    await expect.poll(pullState).toBe("armed");
    expect(indicator()?.getAttribute("role")).toBe("status");
    expect(indicator()?.getAttribute("aria-label")).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
    const target = pullTarget();
    const end = new Touch({ identifier: 1, target, clientX: 200, clientY: 500 });
    target.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [end], bubbles: true }));
    expect(reload).toHaveBeenCalledTimes(1);
    await expect.poll(pullState).toBe("refreshing");
    for (const [i, top] of frameTops().entries()) {
      const by = top - (rest[i] ?? NaN);
      expect(Math.abs(by - pullRefresh.threshold)).toBeLessThanOrEqual(1);
    }
    const chip = indicator()!.firstElementChild!.getBoundingClientRect();
    expect(chip.bottom).toBeLessThanOrEqual(document.querySelector("header")!.getBoundingClientRect().top);
  });

  test("outside the installed app no touch listener is attached and a pull does nothing or moves nothing", async () => {
    displayMode(false);
    const reload = stubReload();
    const added = vi.spyOn(window, "addEventListener");
    restores.push(() => added.mockRestore());
    await show();
    await expect.element(page.getByText("Slept well")).toBeVisible();
    expect(added.mock.calls.filter(([type]) => type === "touchstart")).toEqual([]);
    const rest = frameTops();
    drag(pullTarget(), 300, { release: false });
    expect(document.documentElement.dataset.pull).toBeUndefined();
    expect(frameTops()).toEqual(rest);
    drag(pullTarget(), 300);
    expect(reload).not.toHaveBeenCalled();
    expect(indicator()).toBeNull();
  });

  // B-1136: the indicator is pinned to the viewport's top, over the header,
  // and the root turns primary for the pull, in both themes.
  for (const theme of ["light", "dark"] as const) {
    test(`a pull pins the indicator to the top and turns the root primary (${theme})`, async () => {
      displayMode(true);
      stubReload();
      await show();
      document.documentElement.dataset.theme = theme;
      restores.push(() => delete document.documentElement.dataset.theme);
      await expect.element(page.getByText("Slept well")).toBeVisible();
      const normal = rootColor();
      expect(normal).not.toBe(tokenColor("bg-primary"));
      const header = document.querySelector("header")!;

      drag(pullTarget(), 10, { release: false });
      await expect.poll(pullState).toBe("pulling");
      const el = indicator() as HTMLElement;
      expect(getComputedStyle(el).position).toBe("fixed");
      const top = el.getBoundingClientRect().top;
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(header.getBoundingClientRect().bottom);
      expect(Number(getComputedStyle(el).zIndex)).toBeGreaterThan(
        Number(getComputedStyle(header).zIndex) || 0,
      );
      expect(document.documentElement.classList.contains(PULL_SURFACE)).toBe(true);
      expect(rootColor()).toBe(tokenColor("bg-primary"));
      const chip = el.firstElementChild!;
      expect(getComputedStyle(chip).backgroundColor).toBe(tokenColor("bg-primary"));
      expect(getComputedStyle(chip).color).toBe(tokenColor("text-primary-content"));

      // Let go short of the threshold: the root is back to normal.
      const end = touch(pullTarget(), 220);
      pullTarget().dispatchEvent(
        new TouchEvent("touchend", { touches: [], changedTouches: [end], bubbles: true }),
      );
      await expect.poll(indicator).toBeNull();
      expect(rootColor()).toBe(normal);

      // A cancelled pull puts it back too.
      drag(pullTarget(), 300, { release: false });
      await expect.poll(pullState).toBe("armed");
      expect(rootColor()).toBe(tokenColor("bg-primary"));
      const cancel = touch(pullTarget(), 500);
      pullTarget().dispatchEvent(
        new TouchEvent("touchcancel", { touches: [], changedTouches: [cancel], bubbles: true }),
      );
      await expect.poll(indicator).toBeNull();
      expect(rootColor()).toBe(normal);
      expect(document.documentElement.classList.contains(PULL_SURFACE)).toBe(false);
    });
  }

  // B-3189: the iPhone and Android apps' web view says display-mode browser, yet it is the installed app.
  test("the native app pulls to refresh too, and its web view's own bounce is off", async () => {
    displayMode(false);
    vi.stubEnv("BUILD_TARGET", "native");
    restores.push(() => vi.unstubAllEnvs());
    const reload = stubReload();
    const added = vi.spyOn(window, "addEventListener");
    restores.push(() => added.mockRestore());
    await show();
    await vi.waitFor(() => expect(added.mock.calls.map(([type]) => type)).toContain("touchstart"));
    expect(bounce()).toBe("none");
    drag(pullTarget(), 300);
    await expect.poll(() => reload.mock.calls.length).toBe(1);
  });

  test("a home-screen app only Safari's own word tells of pulls to refresh too, and the page's own bounce is off", async () => {
    displayMode(false);
    Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
    restores.push(() => Reflect.deleteProperty(navigator, "standalone"));
    const reload = stubReload();
    const added = vi.spyOn(window, "addEventListener");
    restores.push(() => added.mockRestore());
    await show();
    await vi.waitFor(() => expect(added.mock.calls.map(([type]) => type)).toContain("touchstart"));
    expect(bounce()).toBe("none");
    drag(pullTarget(), 300);
    await expect.poll(() => reload.mock.calls.length).toBe(1);
  });
});
